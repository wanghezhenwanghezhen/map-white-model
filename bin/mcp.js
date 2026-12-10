#!/usr/bin/env node
import readline from 'node:readline';
import {sourceAnalysis} from '../src/source-analysis.js';
const operations={source_analysis:sourceAnalysis};
const str={type:'string'};
const definitions={
  source_analysis:[{input:str,out:str,intake:str,production:str,previous:str,decisions:str,claims:str,expectedRevision:str},['input','out'],'Generate a candidate gray model, offline viewer and four analysis reports from one handoff.'],
};
const list=Object.entries(definitions).map(([name,[properties,required,description]])=>({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}));
async function answer(req){
  if(req.jsonrpc!=='2.0')throw Object.assign(Error('Invalid JSON-RPC request'),{code:-32600});
  if(req.method==='initialize'){const requested=req.params?.protocolVersion;return {protocolVersion:['2025-11-25','2025-06-18','2025-03-26','2024-11-05'].includes(requested)?requested:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'map-white-model',version:'1.0.0'}};}
  if(req.method==='ping')return {};
  if(req.method==='tools/list')return {tools:list};
  if(req.method==='tools/call'){const {name,arguments:args={}}=req.params??{};if(!Object.hasOwn(operations,name))throw Object.assign(Error('Unknown tool'),{code:-32602});
    try{const result=await operations[name](args,{agentOnly:true});
      return {content:[{type:'text',text:JSON.stringify(result)}]};}catch(e){return {isError:true,content:[{type:'text',text:e.message}]};}}
  throw Object.assign(Error('Method not found'),{code:-32601});
}
for await (const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})){
  if(!line.trim())continue;let req;
  try{req=JSON.parse(line);if(req.id==null)continue;const result=await answer(req);console.log(JSON.stringify({jsonrpc:'2.0',id:req.id,result}));}
  catch(e){console.log(JSON.stringify({jsonrpc:'2.0',id:req?.id??null,error:{code:e.code??-32700,message:e.message}}));}
}
