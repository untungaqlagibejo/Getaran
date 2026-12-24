import { createClient } from "npm:@supabase/supabase-js@2";

const APP_URL = "https://getaran.pages.dev";
const cors = {
  "Access-Control-Allow-Origin": APP_URL,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, range",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
function fromB64(value: string) { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }
function toB64Url(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", ""); }
function fromB64Url(value: string) { const v=value.replace(/-/g,"+").replace(/_/g,"/"); return fromB64(v+"=".repeat((4-v.length%4)%4)); }
function secretKey() { const raw=Deno.env.get("GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY")||""; const bytes=fromB64(raw); if(bytes.length!==32) throw new Error("Kunci enkripsi Google Drive tidak valid."); return bytes; }
async function decrypt(ciphertext:string,iv:string) {
 const key=await crypto.subtle.importKey("raw",secretKey(),"AES-GCM",false,["decrypt"]);
 return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:fromB64(iv)},key,fromB64(ciphertext)));
}
async function sign(payload:Record<string,unknown>) {
 const key=await crypto.subtle.importKey("raw",secretKey(),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const body=toB64Url(new TextEncoder().encode(JSON.stringify(payload)));
 const sig=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(body));
 return body+"."+toB64Url(new Uint8Array(sig));
}
async function verify(ticket:string) {
 const [body,sig,...rest]=ticket.split("."); if(!body||!sig||rest.length) throw new Error("Tautan unduhan tidak valid.");
 const key=await crypto.subtle.importKey("raw",secretKey(),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 if(!await crypto.subtle.verify("HMAC",key,fromB64Url(sig),new TextEncoder().encode(body))) throw new Error("Tautan unduhan tidak valid.");
 const p=JSON.parse(new TextDecoder().decode(fromB64Url(body)));
 if(Number(p.exp)<Math.floor(Date.now()/1000)) throw new Error("Tautan unduhan kedaluwarsa.");
 return p;
}
function clients() {
 const url=Deno.env.get("SUPABASE_URL")||"";
 const key=Deno.env.get("SUPABASE_SECRET_KEY")||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 const anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
 if(!url||!key||!anon) throw new Error("Konfigurasi Supabase belum lengkap.");
 return {admin:createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}),url,key,anon};
}
async function driveToken(admin:any,userId:string) {
 const {data:conn,error}=await admin.from("gv_google_drive_connections").select("encrypted_refresh_token,token_iv").eq("user_id",userId).maybeSingle();
 if(error||!conn) throw new Error("Google Drive belum terhubung di menu Pengaturan.");
 const refresh=await decrypt(conn.encrypted_refresh_token,conn.token_iv);
 const clientId=Deno.env.get("GOOGLE_CLIENT_ID")||"",clientSecret=Deno.env.get("GOOGLE_CLIENT_SECRET")||"";
 const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:refresh,grant_type:"refresh_token"})});
 const data=await response.json();
 if(!response.ok||!data.access_token) throw new Error(data.error_description||data.error||"Gagal memperbarui token Google Drive.");
 return data.access_token as string;
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
 const {admin,key,anon}=clients();
 try {
  if(req.method==="GET") {
   const payload=await verify(new URL(req.url).searchParams.get("ticket")||"");
   const {data:job,error}=await admin.from("gv_youtube_mp3_downloads").select("id,user_id,status,drive_file_id,title").eq("id",payload.id).eq("user_id",payload.uid).maybeSingle();
   if(error||!job||job.status!=="ready"||job.drive_file_id!==payload.fid) return json({error:"File MP3 tidak ditemukan atau sudah kedaluwarsa."},404);
   const token=await driveToken(admin,job.user_id);
   const media=await fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(job.drive_file_id)+"?alt=media",{headers:{Authorization:"Bearer "+token}});
   if(!media.ok) return json({error:"Google Drive gagal mengirim MP3 ("+media.status+")."},502);
   const headers=new Headers(cors); headers.set("Content-Type","audio/mpeg"); headers.set("Content-Disposition",'attachment; filename="'+String(job.title||"musik").replace(/["\\r\\n]/g,"_")+'.mp3"'); headers.set("Cache-Control","private, no-store");
   const length=media.headers.get("Content-Length"); if(length) headers.set("Content-Length",length);
   return new Response(media.body,{headers});
  }
  if(req.method!=="POST") return json({error:"Method tidak didukung."},405);
  const auth=req.headers.get("Authorization")||"";
  if(auth==="Bearer "+key) {
   const body=await req.json(),id=String(body.request_id||"");
   const {data:job,error}=await admin.from("gv_youtube_mp3_downloads").select("id,user_id,status").eq("id",id).maybeSingle();
   if(error||!job||!["processing","ready"].includes(job.status)) return json({error:"Permintaan MP3 tidak ditemukan atau status tidak valid."},404);
   return json({access_token:await driveToken(admin,job.user_id)});
  }
  if(!auth.startsWith("Bearer ")) return json({error:"Sesi login diperlukan."},401);
  const userClient=createClient(Deno.env.get("SUPABASE_URL")!,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:authData,error:authError}=await userClient.auth.getUser(auth.slice(7)),user=authData?.user;
  if(authError||!user||user.app_metadata?.app_role!=="admin") return json({error:"Akses admin diperlukan."},401);
  const body=await req.json().catch(()=>({})),id=String(body.request_id||"");
  const {data:job,error}=await admin.from("gv_youtube_mp3_downloads").select("id,user_id,status,drive_file_id,title,expires_at").eq("id",id).eq("user_id",user.id).maybeSingle();
  if(error||!job||job.status!=="ready"||!job.drive_file_id||!job.expires_at||new Date(job.expires_at).getTime()<=Date.now()) return json({error:"File MP3 tidak tersedia atau sudah kedaluwarsa."},404);
  const ticket=await sign({id:job.id,uid:user.id,fid:job.drive_file_id,exp:Math.floor(Date.now()/1000)+300});
  return json({download_url:Deno.env.get("SUPABASE_URL")+"/functions/v1/youtube-mp3-drive-access?ticket="+encodeURIComponent(ticket)});
 } catch(error) { console.error("youtube-mp3-drive-access:",error); return json({error:error instanceof Error?error.message:"Kesalahan server."},500); }
});