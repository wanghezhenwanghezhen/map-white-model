export function parse(args){
  const options={};
  for(let i=0;i<args.length;i+=2){
    const flag=args[i],value=args[i+1];
    if(!/^--[a-z][a-z-]*$/.test(flag)||value==null||value.startsWith('--'))throw Error('Expected --option value: '+flag);
    const key=flag.slice(2).replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
    if(Object.hasOwn(options,key))throw Error('Repeated option '+flag);
    options[key]=value;
  }
  return options;
}
