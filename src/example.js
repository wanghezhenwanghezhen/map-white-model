import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export function example(out){
  if(!out)throw Error('Supply example --out NEW_DIRECTORY');
  const source=fileURLToPath(new URL('../examples/',import.meta.url));
  fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});
  fs.mkdirSync(out);
  fs.cpSync(source,out,{recursive:true});
  return {out:path.resolve(out),files:fs.readdirSync(out)};
}
