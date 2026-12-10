import {faces,footprint} from './geometry.js';
import {color} from './draw.js';
export function glb(scene) {
  const doc={asset:{version:'2.0',generator:'map-edit-assist'},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[],buffers:[],bufferViews:[],accessors:[],extras:{mapId:scene.mapId,revision:scene.revision,units:scene.units,coordinates:'X east, Y elevation, Z south; numeric axes use declared horizontal units'}};
  if(scene.source?.attribution)doc.asset.copyright=scene.source.attribution;
  const chunks=[],mats=new Map();let length=0;
  function accessor(values) {
    const a=new Float32Array(values),bytes=Buffer.from(a.buffer);
    const index=doc.bufferViews.push({buffer:0,byteOffset:length,byteLength:bytes.length,target:34962})-1;
    length+=bytes.length;chunks.push(bytes);
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];a.forEach((v,i)=>{const k=i%3;min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v);});
    return doc.accessors.push({bufferView:index,componentType:5126,count:a.length/3,type:'VEC3',min,max})-1;
  }
  function material(hex){if(!mats.has(hex)){
    const rgb=[1,3,5].map(i=>{const v=parseInt(hex.slice(i,i+2),16)/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
    mats.set(hex,doc.materials.push({name:hex,doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[...rgb,1],metallicFactor:0,roughnessFactor:1}})-1);
  }return mats.get(hex);}
  for(const p of [...scene.parcels,...(scene.sites??[]),...scene.roads]){
    const primitives=[];
    const members=p.members?.length?p.members:[];
    const model=[...members];
    if(p.rect&&!p.geometry&&!members.some(m=>['ground','water','site'].includes(m.role)))model.unshift({id:'boundary',role:'ground',color:p.color,rings:[footprint(p.rect)]});
    for(const m of model){
      const positions=[],normals=[];
      for(const f of faces(m.rings))for(let i=1;i+1<f.length;i++){
        const [a,b,c]=[f[0],f[i+1],f[i]].map(([x,y,z])=>[x,z*(scene.units.verticalToHorizontal??1),y]);
        const ab=b.map((v,k)=>v-a[k]),ac=c.map((v,k)=>v-a[k]),n=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
        const len=Math.hypot(...n);if(len<1e-10)continue;
        positions.push(...a,...b,...c);for(let j=0;j<3;j++)normals.push(...n.map(v=>v/len));
      }
      if(positions.length)primitives.push({attributes:{POSITION:accessor(positions),NORMAL:accessor(normals)},material:material(color(m.color,'#e6e8df')),extras:{memberId:m.id,group:m.group,role:m.role}});
    }
    const node={name:p.name??p.id,extras:{parcelId:p.id}};
    if(primitives.length)node.mesh=doc.meshes.push({primitives})-1;
    doc.scenes[0].nodes.push(doc.nodes.push(node)-1);
  }
  doc.buffers.push({byteLength:length});if(!length)for(const k of ['buffers','bufferViews','accessors','materials','meshes'])delete doc[k];
  let json=Buffer.from(JSON.stringify(doc));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
  const head=Buffer.alloc(20);head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(20+json.length+(length?8+length:0),8);head.writeUInt32LE(json.length,12);head.write('JSON',16);
  if(!length)return Buffer.concat([head,json]);
  const bin=Buffer.alloc(8);bin.writeUInt32LE(length);bin.write('BIN\0',4);
  return Buffer.concat([head,json,bin,...chunks]);
}

