(function(){
'use strict';
const cfg=window.TANKS_CHAT_CONFIG||{};
const toggle=document.getElementById('tankChatToggle');
const panel=document.getElementById('tankChatPanel');
const messages=document.getElementById('tankChatMessages');
const status=document.getElementById('tankChatStatus');
const input=document.getElementById('tankChatInput');
const form=document.getElementById('tankChatForm');
if(!toggle||!panel)return;
toggle.addEventListener('click',()=>{panel.hidden=!panel.hidden;if(!panel.hidden)input.focus();});
document.getElementById('tankChatClose').addEventListener('click',()=>panel.hidden=true);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tgUser=()=>{try{return window.Telegram&&window.Telegram.WebApp&&window.Telegram.WebApp.initDataUnsafe&&window.Telegram.WebApp.initDataUnsafe.user;}catch(e){return null;}};
const u=tgUser();
const nickname=((u&&(u.username?'@'+u.username:[u.first_name,u.last_name].filter(Boolean).join(' ')))||'Игрок').trim().slice(0,32);
let client=null,channel=null,lastSent=0;
function setStatus(s){status.textContent=s;}
function addMessage(m){
 if(messages.querySelector('[data-message-id="'+String(m.id)+'"]'))return;
 const el=document.createElement('div');el.className='tank-chat-msg';el.dataset.messageId=String(m.id);
 const d=new Date(m.created_at||Date.now());
 el.innerHTML='<span class="tank-chat-time">'+d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+'</span><div class="tank-chat-name">'+esc(m.nickname||'Игрок')+'</div><div>'+esc(m.message)+'</div>';
 messages.appendChild(el);while(messages.children.length>100)messages.removeChild(messages.firstChild);messages.scrollTop=messages.scrollHeight;
}
async function start(){
 if(!cfg.url||!cfg.anonKey||cfg.url.includes('YOUR_')||cfg.anonKey.includes('YOUR_')){setStatus('Не настроен Supabase');return;}
 if(!window.supabase){setStatus('Не загрузилась библиотека чата. Обнови страницу.');return;}
 try{
  client=window.supabase.createClient(cfg.url,cfg.anonKey);
  const {data:sessionData}=await client.auth.getSession();
  if(!sessionData.session){const {error}=await client.auth.signInAnonymously();if(error)throw error;}
  const {data,error}=await client.from('chat_messages').select('id,nickname,message,created_at').order('created_at',{ascending:false}).limit(50);
  if(error)throw error;
  messages.innerHTML='';(data||[]).reverse().forEach(addMessage);
  channel=client.channel('tankzors-global-chat').on('postgres_changes',{event:'INSERT',schema:'public',table:'chat_messages'},payload=>addMessage(payload.new)).subscribe(s=>{
   if(s==='SUBSCRIBED')setStatus('Общий чат · подключён');
   else if(s==='CHANNEL_ERROR'||s==='TIMED_OUT')setStatus('Связь прервана. Перезагрузи игру.');
  });
 }catch(e){console.error('Tank chat:',e);setStatus('Ошибка подключения. Проверь Supabase и SQL.');}
}
form.addEventListener('submit',async e=>{
 e.preventDefault();const message=input.value.trim();if(!message||!client)return;
 if(message.length>300){setStatus('Максимум 300 символов');return;}
 if(Date.now()-lastSent<3200){setStatus('Подожди 3 секунды перед следующим сообщением');return;}
 lastSent=Date.now();input.disabled=true;
 try{
  const {error}=await client.from('chat_messages').insert({nickname,message});
  if(error)throw error;
  input.value='';setStatus('Общий чат · подключён');
 }catch(e){
  console.error(e);
  const msg=String(e&&e.message||'');
  if(msg.includes('rate limit')||msg.includes('wait before'))setStatus('Слишком часто. Подожди немного.');
  else setStatus('Не удалось отправить. Попробуй ещё раз.');
 }finally{input.disabled=false;input.focus();}
});
start();
})();