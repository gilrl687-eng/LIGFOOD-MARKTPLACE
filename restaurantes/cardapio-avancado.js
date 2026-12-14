(() => {
"use strict";
const form=document.getElementById("productForm");
const root=form?.querySelector(".advanced-groups");
const status=document.getElementById("advancedGroupsMessage");
function addRow(group){
 const rows=group.querySelector("[data-option-rows]");
 const type=group.dataset.advancedGroup;
 const row=document.createElement("div");row.className="advanced-option-row";
 const name=document.createElement("input");name.type="text";name.maxLength=120;name.placeholder="Nome da opção";name.required=true;name.setAttribute("aria-label","Nome da opção");
 const price=document.createElement("input");price.type="number";price.min="0";price.step=".01";price.placeholder="Preço físico";price.value="0";price.required=true;price.setAttribute("aria-label","Preço físico em reais");if(type==="gratis")price.disabled=true;
 const del=document.createElement("button");del.type="button";del.className="btn btn-light";del.textContent="×";del.setAttribute("aria-label","Remover opção");del.addEventListener("click",()=>row.remove());
 row.append(name,price,del);rows.append(row);
}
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
  groups.push({tipo:type,titulo,opcoes});
 });
 return groups;
}
if(form&&root){
 root.addEventListener("change",e=>{
  if(!e.target.matches("[data-enable-group]"))return;
  const group=e.target.closest("[data-advanced-group]");
  const fields=group.querySelector(".advanced-fields");
  fields.hidden=!e.target.checked;
  if(e.target.checked&&!fields.querySelector("[data-option-rows]").children.length)addRow(group);
 });
 root.addEventListener("click",e=>{
  const button=e.target.closest("[data-add-option]");
  if(button)addRow(button.closest("[data-advanced-group]"));
 });
 window.ligfoodSalvarGruposAvancados=async produtoId=>{
  const groups=collect();
  if(!groups.length)return;
  const db=window.ligfoodPortalDb;
  if(!db)throw new Error("A conexão segura do restaurante não está disponível.");
  status.textContent="Salvando complementos…";status.style.color="#116b3b";
  const {error}=await db.rpc("ligfood_salvar_grupos_produto",{p_produto_id:produtoId,p_grupos:groups});
  if(error)throw error;
  status.textContent="Complementos salvos com sucesso!";
 };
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
}
})();