const http=require('http'),fs=require('fs'),path=require('path');
const MODELOS=['gemini-3.5-flash','gemini-3.5-flash-lite'];
const env={};
const ficheiro=path.join(__dirname,'chaves','chaves.env');
for(const l of (fs.existsSync(ficheiro)?fs.readFileSync(ficheiro,'utf8'):'').split(/\r?\n/)){
  const m=l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
  if(m)env[m[1]]=m[2];
}
for(const k of ['GEMINI_API_KEY','SENHA'])if(process.env[k])env[k]=process.env[k];
// Sem SENHA o bot só abre neste computador.
const HOST=env.SENHA?'0.0.0.0':'127.0.0.1';
function autorizado(req){
  if(!env.SENHA)return true;
  const [,b]=String(req.headers.authorization||'').split(' ');
  const texto=Buffer.from(b||'','base64').toString();
  return texto.slice(texto.indexOf(':')+1)===env.SENHA;
}
let ultimo=0;
function responder(res,codigo,obj){
  res.writeHead(codigo,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(obj));
}
async function analisar(dados){
  const pedido='És um analista técnico prudente. Analisa estes dados reais da Deriv. Se a tendência não for clara, responde AGUARDAR. Responde só em JSON: {"sinal":"COMPRA"|"VENDA"|"AGUARDAR","velas":inteiro de 1 a 12,"saida":número (preço alvo),"motivo":"uma frase em português"}. Dados: '+JSON.stringify(dados);
  let j,erro;
  for(const modelo of [MODELOS[0],MODELOS[1],MODELOS[1]]){
    if(erro)await new Promise(ok=>setTimeout(ok,2000));
    const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+modelo+':generateContent',{
      method:'POST',
      headers:{'Content-Type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},
      body:JSON.stringify({contents:[{parts:[{text:pedido}]}],generationConfig:{responseMimeType:'application/json'}}),
      signal:AbortSignal.timeout(30000)
    }).catch(e=>({ok:false,status:503,json:async()=>({error:{message:e.message}})}));
    j=await r.json().catch(()=>({}));
    if(r.ok){erro=null;break}
    erro=new Error('Gemini: '+(j.error?.message||r.status));
    if(![429,500,503,504].includes(r.status))break;
  }
  if(erro)throw erro;
  return JSON.parse(j.candidates[0].content.parts.map(p=>p.text||'').join(''));
}
http.createServer((req,res)=>{
  if(!autorizado(req)){
    res.writeHead(401,{'WWW-Authenticate':'Basic realm="The Real Ghost", charset="UTF-8"'});
    return res.end('Senha necessaria');
  }
  if(req.method==='GET'&&(req.url==='/'||req.url==='/index.html')){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    return fs.createReadStream(path.join(__dirname,'public','index.html')).pipe(res);
  }
  if(req.method!=='POST'||req.url!=='/api/analisar'||!String(req.headers['content-type']).startsWith('application/json'))
    return responder(res,404,{erro:'Não encontrado'});
  let corpo='';
  req.on('data',p=>{corpo+=p;if(corpo.length>20000)req.destroy()});
  req.on('end',async()=>{
    if(!env.GEMINI_API_KEY)return responder(res,500,{erro:'Falta a GEMINI_API_KEY em chaves/chaves.env'});
    if(Date.now()-ultimo<5000)return responder(res,429,{erro:'Aguarde 5 segundos.'});
    ultimo=Date.now();
    try{responder(res,200,await analisar(JSON.parse(corpo)))}
    catch(e){responder(res,502,{erro:e.message})}
  });
}).listen(process.env.PORT||3000,HOST,()=>console.log('👻 The Real Ghost: http://localhost:'+(process.env.PORT||3000)));
