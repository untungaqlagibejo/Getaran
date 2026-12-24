import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"https://getaran.pages.dev","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
function validYoutubeUrl(raw:unknown):string|null{
 if(typeof raw!=="string"||raw.length>2048)return null;
 try{const url=new URL(raw);const host=url.hostname.toLowerCase().replace(/^www\./,"").replace(/^m\./,"");
  if(!["http:","https:"].includes(url.protocol)||!["youtube.com","youtu.be","music.youtube.com"].includes(host))return null;
  if(host==="youtu.be"&&!url.pathname.split("/").filter(Boolean)[0])return null;
  if(host!=="youtu.be"&&!url.searchParams.get("v")&&!/^\/(shorts|live|embed)\//.test(url.pathname))return null;
  return url.toString();
 }catch{return null;}
}
Deno.serve(async(req:Request)=>{
 const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return json({error:"Method not allowed."},405);
 try{
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY"),token=Deno.env.get("GITHUB_ACTIONS_TOKEN");
  if(!url||!anon)return json({error:"Konfigurasi Supabase belum lengkap."},500);
  if(!token)return json({error:"GITHUB_ACTIONS_TOKEN belum tersedia pada Supabase Function Secrets."},500);
  const authorization=req.headers.get("Authorization")||"";if(!authorization.startsWith("Bearer "))return json({error:"Silakan login terlebih dahulu."},401);
  const client=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:authData,error:authError}=await client.auth.getUser(),user=authData?.user;
  if(authError||!user)return json({error:"Sesi login tidak valid."},401);
  if(user.app_metadata?.app_role!=="admin")return json({error:"Akses admin diperlukan."},403);
  const body=await req.json().catch(()=>({})),youtubeUrl=validYoutubeUrl(body?.youtube_url);
  if(!youtubeUrl)return json({error:"Link YouTube tidak valid atau tidak didukung."},400);
  const {data:job,error:insertError}=await client.from("gv_youtube_mp3_downloads").insert({user_id:user.id,youtube_url:youtubeUrl,status:"queued"}).select("id").single();
  if(insertError||!job)return json({error:"Gagal membuat antrean download: "+(insertError?.message||"unknown")},500);
  const dispatch=await fetch("https://api.github.com/repos/untungaqlagibejo/Getaran/actions/workflows/youtube-mp3-download.yml/dispatches",{
   method:"POST",headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json","User-Agent":"Getaran-Virtual-YouTube-MP3"},
   body:JSON.stringify({ref:"main",inputs:{request_id:job.id}})
  });
  if(dispatch.status!==204){const detail=await dispatch.text();await client.from("gv_youtube_mp3_downloads").update({status:"failed",error_message:"GitHub gagal memulai worker: "+detail.slice(0,500)}).eq("id",job.id).eq("user_id",user.id);return json({error:"GitHub gagal memulai proses download: "+detail.slice(0,400)},502);}
  return json({success:true,request_id:job.id,message:"Permintaan download diterima."});
 }catch(error){console.error("dispatch-youtube-mp3:",error);return json({error:error instanceof Error?error.message:"Gagal memulai download MP3."},500);}
});
