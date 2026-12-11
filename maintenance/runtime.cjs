// Runtime binaries may move after an official update; data and Profile stay put.
const fs=require('node:fs'),path=require('node:path');
function resolveRuntime(root,env=process.env){
 const file=path.join(root,'data/maintenance/host-runtime.json');let saved;
 if(!env.DSH_CHARACTER_HOST_ROOT&&!env.DSH_RUNTIME_ROOT&&fs.existsSync(file)){
  const value=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));if(value.schemaVersion!==1||typeof value.runtimeRoot!=='string')throw Error('Invalid host runtime selection');saved=value.runtimeRoot;
 }
 const value=env.DSH_CHARACTER_HOST_ROOT||env.DSH_RUNTIME_ROOT||saved||root;
 if(!path.isAbsolute(value))throw Error('Host runtime directory must be absolute');
 const runtimeRoot=path.resolve(value),layout=hostLayout(runtimeRoot);return {runtimeRoot,exe:layout.exe,archive:layout.archive,resources:layout.resources};
}
// Files of an official Host. Windows: <root>/DeepSeek Harness.exe and
// <root>/resources. macOS: <root> is "DeepSeek Harness.app" or its Contents;
// Contents/MacOS/DeepSeek Harness and Contents/Resources. Any other folder
// keeps the Windows layout (e.g. a copied Host or a test fixture).
function hostLayout(root,platform=process.platform){
 root=path.resolve(root);
 if(platform==='darwin'&&(path.basename(root)==='Contents'||fs.existsSync(path.join(root,'Contents','MacOS')))){
  const contents=path.basename(root)==='Contents'?root:path.join(root,'Contents'),resources=path.join(contents,'Resources');
  return {root:contents,bundle:true,exe:path.join(contents,'MacOS','DeepSeek Harness'),resources,archive:path.join(resources,'app.asar')};
 }
 const resources=path.join(root,'resources');
 // Linux keeps the executable name the earlier tools assumed.
 return {root,bundle:false,exe:path.join(root,platform==='linux'?'deepseek-harness':'DeepSeek Harness.exe'),resources,archive:path.join(resources,'app.asar')};
}
module.exports={resolveRuntime,hostLayout};
if(require.main===module)console.log(resolveRuntime(path.resolve(__dirname,'..')).runtimeRoot);
