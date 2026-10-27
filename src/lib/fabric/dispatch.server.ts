import { FabricBlocked, resolveExecutionPolicy, rolloutEnabled, selectDispatchTargets, type DispatchScope, type ExecutionPolicy } from "./dispatch-policy";
import { approvedEndpoint, enforceEgressBoundary, transportOrigins } from "./endpoint";
import { loadCandidateTargets } from "./shadow.server";
import { sha256 } from "../runtime/common.server";
import type { CandidateTarget } from "./types";
import { APPROVAL_MAX_AGE_SECONDS, freshEvidence as fresh } from "./freshness";
import { destinationAllowed } from "./hybrid-safety";

// Scoped reads are checked for errors here; shadow's permissive loader is never an authorisation gate alone.
type Db = any;
export type FabricPlan = { scope: DispatchScope; policy: ExecutionPolicy; targets: CandidateTarget[]; required: string[]; tokens: number; version: {id:string;model_identifier:string|null}; };
export async function targetSnapshot(db: Db, org: string, id: string): Promise<string> {
  const {data:t,error} = await db.from("execution_targets").select("*").eq("organization_id",org).eq("id",id).single();
  if (error||!t) throw new FabricBlocked("TARGET_NOT_FOUND");
  const [n,r,m,nr,rm] = await Promise.all([
    db.from("compute_nodes").select("id,endpoint,protocol,privacy_class,trust_level,region").eq("organization_id",org).eq("id",t.compute_node_id).maybeSingle(),
    db.from("runtimes").select("id,endpoint,protocol,runtime_type,configuration,status").eq("organization_id",org).eq("id",t.runtime_id).maybeSingle(),
    db.from("models").select("id,model_identifier,capabilities,context_window,status").eq("organization_id",org).eq("id",t.model_id).single(),
    db.from("node_runtimes").select("status").eq("node_id",t.compute_node_id).eq("runtime_id",t.runtime_id),
    db.from("runtime_models").select("status,capabilities").eq("runtime_id",t.runtime_id).eq("model_id",t.model_id),
  ]);
  if ([n,r,m,nr,rm].some(x=>x.error)) throw new FabricBlocked("READINESS_UNAVAILABLE");
  // Exclude operational status/heartbeat/readiness timestamps; include every safety-relevant editable value.
  const {readiness_status,readiness_reasons,readiness_checked_at,updated_at,created_at,...config}=t;
  return sha256(JSON.stringify({config,node:n.data,runtime:r.data,model:m.data,nodeLink:nr.data,modelLink:rm.data}));
}
export async function readPolicy(db:Db,scope:DispatchScope) {
  const {data,error}=await db.from("execution_policies").select("*").eq("organization_id",scope.org).eq("active",true);
  if(error) throw new FabricBlocked("POLICY_UNAVAILABLE",503);
  return resolveExecutionPolicy(data??[],scope);
}
export async function dispatchCandidates(db:Db,policy:ExecutionPolicy,required:string[],tokens:number,env:Record<string,string|undefined>) {
  const targets=await loadCandidateTargets(db,policy.organization_id);
  const result:CandidateTarget[]=[];
  for(const t of targets.filter(t=>policy.allowed_target_ids.includes(t.id))) {
    if(t.kind==="MANAGED") {
      // Existing gateway supports text but other managed adapter operations must be separately verified.
      const {data:m,error}=await db.from("models").select("availability,availability_checked_at,provider_id").eq("id",t.modelId).eq("organization_id",policy.organization_id).maybeSingle();
      const {data:p}=m ? await db.from("providers").select("slug,status,health_status,health_checked_at").eq("id",m.provider_id).eq("organisation_id",policy.organization_id).maybeSingle():{data:null};
       if(error||!m||p?.slug!=="lovable-ai"||p.status!=="CONFIGURED"||p.health_status!=="HEALTHY"||m.availability!=="AVAILABLE"||!fresh(p.health_checked_at,APPROVAL_MAX_AGE_SECONDS)||!fresh(m.availability_checked_at,APPROVAL_MAX_AGE_SECONDS)) continue;
      t.evidence=t.evidence.map(e=>e.capability==="TEXT_GENERATION"?{...e,level:"VERIFIED",source:"managed_adapter_text_contract"}:e);
      result.push(t); continue;
    }
    try {
      enforceEgressBoundary(env);
      const {data:tr,error}=await db.from("execution_transports").select("*").eq("target_id",t.id).eq("organization_id",policy.organization_id).maybeSingle();
       if(error||!tr||tr.revoked_at||tr.adapter!=="OPENAI_CHAT"||!fresh(tr.validated_at,APPROVAL_MAX_AGE_SECONDS)||tr.validation_error) continue;
      approvedEndpoint(tr.endpoint,transportOrigins(env));
      if(tr.target_snapshot!==await targetSnapshot(db,policy.organization_id,t.id)) continue;
      const {data:n}=await db.from("compute_nodes").select("trust_level,status").eq("id",t.computeNodeId).eq("organization_id",policy.organization_id).maybeSingle();
      const {data:c,error:ce}=await db.from("node_credentials").select("id,last_verified_at,last_status,expires_at,revoked_at").eq("node_id",t.computeNodeId).eq("organization_id",policy.organization_id).is("revoked_at",null).gt("expires_at",new Date().toISOString());
      if(ce||!n||!["TRUSTED","VERIFIED"].includes(n.trust_level)||!c?.some((x:any)=>fresh(x.last_verified_at,policy.constraints.maxHealthAgeSeconds)&&["ONLINE","DEGRADED"].includes(x.last_status))) continue;
      const {data:nr}=await db.from("node_runtimes").select("status").eq("node_id",t.computeNodeId).eq("runtime_id",t.runtimeId).maybeSingle();
      const {data:rm}=await db.from("runtime_models").select("status").eq("runtime_id",t.runtimeId).eq("model_id",t.modelId).maybeSingle();
      const {data:rt}=await db.from("runtimes").select("status").eq("id",t.runtimeId).eq("organization_id",policy.organization_id).maybeSingle();
      if(nr?.status!=="ACTIVE"||rm?.status!=="ACTIVE"||rt?.status!=="ACTIVE") continue;
      t.evidence=t.evidence.filter(e=>!tr.verified_capabilities.includes(e.capability));
      for(const capability of tr.verified_capabilities) t.evidence.push({capability,level:"VERIFIED",source:"approved_chat_probe"});
      result.push(t);
    } catch { /* fail closed: this target cannot establish readiness */ }
  }
  return selectDispatchTargets(policy,result,required,tokens);
}
export async function prepareFabric(db:Db,p:{scope:DispatchScope;version:{id:string;model_identifier:string|null}|null;required:string[];tokens:number;mode:string;tools:boolean;requestedModel?:string},env:Record<string,string|undefined>):Promise<FabricPlan|null> {
  const policy=await readPolicy(db,p.scope); if(!policy) return null;
  if(!policy.hybrid_safety || policy.max_task_cost_usd === null) throw new FabricBlocked("HYBRID_SAFETY_REQUIRED");
  // Every configured request is policy-bound even with the rollout flag disabled.
  if(!rolloutEnabled(env,p.scope)) throw new FabricBlocked("FABRIC_DISPATCH_DISABLED");
  if(p.mode!=="sync"||p.tools||p.required.some(x=>!["text","chat","text_generation"].includes(x.toLowerCase()))) throw new FabricBlocked("LOCAL_OPERATION_UNSUPPORTED",422);
  if(!p.version?.model_identifier) throw new FabricBlocked("APPROVED_AGENT_VERSION_REQUIRED");
  const targets=(await dispatchCandidates(db,policy,p.required,p.tokens,env)).filter(t => destinationAllowed(policy.hybrid_safety as NonNullable<typeof policy.hybrid_safety>, policy.mode, t));
  const filtered:CandidateTarget[]=[];
  for(const t of targets) {
    const {data:m}=await db.from("models").select("model_identifier").eq("id",t.modelId).eq("organization_id",p.scope.org).maybeSingle();
    if(m?.model_identifier===p.version.model_identifier&&(!p.requestedModel||p.requestedModel==="auto"||p.requestedModel===m.model_identifier||p.requestedModel===t.modelId)) filtered.push(t);
  }
  if(!filtered.length) throw new FabricBlocked("NO_AUTHORISED_READY_TARGET",422);
  return {scope:p.scope,policy,targets:filtered,required:p.required,tokens:p.tokens,version:p.version};
}
export async function revalidateDispatch(db:Db,plan:FabricPlan,targetId:string,env:Record<string,string|undefined>) {
  if(!rolloutEnabled(env,plan.scope)) throw new FabricBlocked("FABRIC_DISPATCH_DISABLED");
  const policy=await readPolicy(db,plan.scope);
  if(!policy||policy.id!==plan.policy.id||policy.version!==plan.policy.version) throw new FabricBlocked("POLICY_CHANGED");
  if(!policy.hybrid_safety || JSON.stringify(policy.hybrid_safety)!==JSON.stringify(plan.policy.hybrid_safety)) throw new FabricBlocked("HYBRID_SAFETY_CHANGED");
  const targets=await dispatchCandidates(db,policy,plan.required,plan.tokens,env);
  const target=targets.find(t=>t.id===targetId); if(!target) throw new FabricBlocked("TARGET_NO_LONGER_ELIGIBLE");
  if(!destinationAllowed(policy.hybrid_safety,policy.mode,target)) throw new FabricBlocked("DATA_DESTINATION_BLOCKED");
  const {data:a}=await db.from("agents").select("active_version_id,status").eq("id",plan.scope.agent).eq("organization_id",plan.scope.org).maybeSingle();
  if(a?.status!=="ACTIVE"||a.active_version_id!==plan.version.id) throw new FabricBlocked("AGENT_VERSION_CHANGED");
  const {data:approved,error}=await db.rpc("assure_version_approved",{_version:plan.version.id});
  if(error||approved!==true) throw new FabricBlocked("ASSURE_APPROVAL_REQUIRED");
  const {data:limits,error:le}=await db.from("accept_agent_limits").select("frozen").eq("agent_id",plan.scope.agent).maybeSingle();
  if(le||limits?.frozen) throw new FabricBlocked("AGENT_FROZEN");
   // Verify the signature, FULL use, expiry, revocation and current approval in the database.
   const {data:permitId,error:pe}=await db.rpc("fabric_valid_permit",{_org:plan.scope.org,_agent:plan.scope.agent,_version:plan.version.id});
   if(pe||!permitId) throw new FabricBlocked("ACCEPT_PERMIT_REQUIRED");
  const {data:model}=await db.from("models").select("*").eq("organization_id",plan.scope.org).eq("id",target.modelId).single();
  if(!model||model.model_identifier!==plan.version.model_identifier) throw new FabricBlocked("MODEL_OUTSIDE_APPROVED_VERSION");
  const {data:transport}=target.kind==="NODE"?await db.from("execution_transports").select("*").eq("target_id",target.id).eq("organization_id",plan.scope.org).single():{data:null};
   return {target,model,transport,permitId};
}