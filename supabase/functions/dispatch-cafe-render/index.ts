import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const headers={"Access-Control-Allow-Origin":"https://getaran.pages.dev","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
Deno.serve(async req=>{
 if(req.method==="OPTIONS") return new Response("ok",{headers});
 const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...headers,"Content-Type":"application/json"}});
 if(req.method!=="POST") return json({error:"Method not allowed"},405);
 try{
  const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
  if(!token) return json({error:"Sesi admin tidak ditemukan."},401);
  const url=Deno.env.get("SUPABASE_URL")!, anon=Deno.env.get("SUPABASE_ANON_KEY")!;
  const client=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}}});
  const {data:{user},error}=await client.auth.getUser();
  if(error||!user||user.app_metadata?.app_role!=="admin") return json({error:"Akses admin tidak diizinkan."},403);
  const {job_id}=await req.json();
  const {data:job,error:jobError}=await client.from("gv_cafe_render_jobs").select("id").eq("id",job_id).eq("user_id",user.id).maybeSingle();
  if(jobError||!job) throw new Error("Antrean Cafe Session tidak ditemukan.");
  const gh=Deno.env.get("GITHUB_ACTIONS_TOKEN");
  if(!gh) throw new Error("Secret GITHUB_ACTIONS_TOKEN belum dipasang pada Supabase Edge Functions.");
  const response=await fetch("https://api.github.com/repos/untungaqlagibejo/Getaran/actions/workflows/cafe-render.yml/dispatches",{method:"POST",headers:{"Accept":"application/vnd.github+json","Authorization":"Bearer "+gh,"X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"},body:JSON.stringify({ref:"main",inputs:{job_id}})});
  if(!response.ok) throw new Error("GitHub Actions dispatch gagal ("+response.status+"): "+(await response.text()).slice(0,900));
  return json({ok:true,job_id});
 }catch(e){return json({error:e instanceof Error?e.message:"Gagal memulai render."},400);}
});
