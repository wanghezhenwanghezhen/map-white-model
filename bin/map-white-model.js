#!/usr/bin/env node
import {parse} from '../src/args.js';
import {example} from '../src/example.js';
import {sourceAnalysis} from '../src/source-analysis.js';
const args=process.argv.slice(2);
try{
  if(!args.length||args.includes('--help'))console.log('map-white-model example --out DIR | --input SOURCE.json --out NEW_DIR [--intake INTAKE.json | --claims VERIFIED.json] [--production CONFIG] [--previous REPORT] [--decisions FILE] [--expected-revision REV]');
  else console.log(JSON.stringify(args[0]==='example'?example(parse(args.slice(1)).out):sourceAnalysis(parse(args)),null,2));
}catch(error){console.error(error.message);process.exitCode=1;}
