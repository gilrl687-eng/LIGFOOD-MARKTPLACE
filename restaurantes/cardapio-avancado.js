(() => {
"use strict";
const form=document.getElementById("productForm");
const db=window.ligfoodPortalDb;
const db=window.supabase?.createClient ? null : null;
if(!form)return;
const root=form.querySelector(".advanced-groups");
const status=document.getElementById("advancedGroupsMessage");
const money=n=>Number(n||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
function addRow(group){
 const rows=group.querySelector("[data-option-rows]");
 const type=group.dataset.advancedGroup;
 const row=document.createElement("div");row.className="advanced-option-row";
 const name=document.createElement("input");name.type="text";name.maxLength=120;name.placeholder="Nome da opção";name.required=true;name.setAttribute("aria-label","Nome da opção");
 const price=document.createElement("input");price.type="number";price.min="0";price.step=".01";price.placeholder="Preço físico";price.value="0";price.required=true;price.setAttribute("aria-label","Preço físico em reais");if(type==="gratis")price.disabled=true;
 const del=document.createElement("button");del.type="button";del.className="btn btn-light";del.textContent="×";del.setAttribute("aria-label","Remover opção");del.addEventListener("click",()=>row.remove());
 row.append(name,price,del);rows.append(row);
}
root.addEventListener("change",e=>{
 if(e.target.matches("[data-enable-group]")){
  const fields=e.target.closest("[data-advanced-group]").querySelector(".advanced-fields");
  fields.hidden=!e.target.checked;
  if(e.target.checked&&!fields.querySelector("[data-option-rows]").children.length)addRow(e.target.closest("[data-advanced-group]"));
 }
});
root.addEventListener("click",e=>{
 const button=e.target.closest("[data-add-option]");if(button)addRow(button.closest("[data-advanced-group]"));
});
function collect(){
 const groups=[];
 root.querySelectorAll("[data-advanced-group]").forEach(group=>{
  if(!group.querySelector("[data-enable-group]").checked)return;
  const type=group.dataset.advancedGroup;
  const titulo=group.querySelector("[data-group-title]").value.trim();
  const opcoes=[...group.querySelectorAll(".advanced-option-row")].map(row=>({
   nome:row.querySelector('input[type="text"]').value.trim(),
   preco_fisico:type==="gratis"?0:Number(row.querySelector('input[type="number"]').value)
  }));
  if(!titulo)throw new Error("Informe o nome de cada grupo ativado.");
  if(!opcoes.length||opcoes.some(o=>!o.nome||!Number.isFinite(o.preco_fisico)||o.preco_fisico<0))throw new Error("Preencha corretamente todas as opções dos grupos ativados.");
  groups.push({type,titulo,opcoes});
 });
 return groups;
}
window.addEventListener("ligfood:produto-criado",async event=>{
 const produtoId=event.detail?.produtoId;if(!produtoId)return;
 let groups;
 try{groups=collect();}catch(error){status.textContent=error.message;status.style.color="#b42318";return;}
 if(!groups.length){status.textContent="Produto cadastrado sem grupos adicionais.";return;}
 status.textContent="Salvando complementos…";status.style.color="#116b3b";
 try{
  for(let index=0;index<groups.length;index++){
   const g=groups[index];
   const {data:grupo,error:groupError}=await db.from("ligfood_grupos_opcoes_produto").insert({
    produto_id:produtoId,titulo:g.titulo,tipo:g.type,minimo_escolhas:g.type==="obrigatorio"?1:0,
    maximo_escolhas:g.type==="obrigatorio"?1:null,ordem:index,ativo:true
   }).select("id").single();
   if(groupError)throw groupError;
   const {error:optionError}=await window.ligfoodDb.from("ligfood_opcoes_produto").insert(g.opcoes.map((o,i)=>({
    grupo_id:grupo.id,nome:o.nome,preco_fisico:o.preco_fisico,ordem:i,ativo:true
   })));
   if(optionError)throw optionError;
  }
  status.textContent="Produto e complementos cadastrados com sucesso!";
 }catch(error){
  status.textContent="O produto foi criado, mas houve falha ao salvar os complementos: "+(error.message||"erro inesperado")+". Não cadastre novamente o produto; tente salvar os complementos depois.";
  status.style.color="#b42318";
 }
});
const originalReset=form.reset.bind(form);
form.addEventListener("reset",()=>{
 setTimeout(()=>{
  root.querySelectorAll("[data-advanced-group]").forEach(group=>{
   group.querySelector("[data-enable-group]").checked=false;
   group.querySelector(".advanced-fields").hidden=true;
   group.querySelector("[data-option-rows]").innerHTML="";
  });
  status.textContent="";
 },0);
});
})();