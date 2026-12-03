import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ChannelSelectMenuBuilder, RoleSelectMenuBuilder, ChannelType, ModalBuilder, TextInputBuilder, TextInputStyle, EmbedBuilder } from "discord.js";

const OWNER_ID = "1427297946151551148";
const STOCK = [
  { id: "perm35", name: "Multiplicador permanente x3.5", price: 85000, value: 3.5 },
  { id: "perm4", name: "Multiplicador permanente x4", price: 150000, value: 4 },
  { id: "perm5", name: "Multiplicador permanente x5", price: 300000, value: 5 },
  { id: "temp2", name: "Impulso x2 durante 6 horas", price: 18000, value: 2, duration: 21600000 },
  { id: "temp3", name: "Impulso x3 durante 3 horas", price: 35000, value: 3, duration: 10800000 },
  { id: "temp5", name: "Impulso x5 durante 1 hora", price: 60000, value: 5, duration: 3600000 }
];
const ensure = (ctx, gid) => {
  ctx.config.prefixes ??= {};
  ctx.config.prefixes[gid] ??= ["f:", "f!"];
  ctx.config.merchant ??= {};
  ctx.config.merchant.guilds ??= {};
  ctx.config.merchant.cooldowns ??= {};
  ctx.config.tradeSessions ??= {};
};
const items = objects => ["class4","class3","class2","class1","special","ultra"].flatMap(c => (objects[c] ?? []).map(x => ({ ...x, id: c + ":" + x.name })));
const itemById = (objects, id) => items(objects).find(x => x.id === id);
const err = (i, s) => i.reply({ content: s, ephemeral: true });
const open = (ctx, gid) => {
  ensure(ctx, gid);
  const m = ctx.config.merchant.guilds[gid];
  if (!m || m.expiresAt <= Date.now()) { if (m) { delete ctx.config.merchant.guilds[gid]; ctx.saveConfig(); } return false; }
  return true;
};
const night = (ctx, gid) => {
  let h;
  try { h = Number(new Intl.DateTimeFormat("en-US", { timeZone: ctx.config.merchant.timeZones?.[gid] || "America/Bogota", hour: "2-digit", hourCycle: "h23" }).format(new Date())); }
  catch { h = new Date().getUTCHours(); }
  return h >= 20 || h < 5;
};

async function market(i, ctx) {
  const gid = i.guild.id;
  if (!open(ctx, gid)) return err(i, "🌑 El mercado negro no está aquí. Solo aparece de noche y es difícil encontrarlo.");
  const u = ctx.getUser(gid, i.user.id);
  const buy = new StringSelectMenuBuilder().setCustomId("bm_buy").setPlaceholder("Comprar mejoras clandestinas").addOptions(STOCK.map(p => ({ label: p.name, description: p.price.toLocaleString("es-CO") + " monedas", value: p.id })));
  const sell = [];
  for (const [id, n] of Object.entries(u.inventory || {})) {
    const x = itemById(ctx.objects, id);
    if (n > 0 && x && (x.soulbound || x.blackMarketOnly || (x.value ?? x.price ?? 0) >= 100)) sell.push({ id, n, x });
  }
  const rows = [new ActionRowBuilder().addComponents(buy)];
  if (sell.length) rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId("bm_sell").setPlaceholder("Vender reliquias especiales").addOptions(sell.slice(0,25).map(x => ({ label: x.x.name.slice(0,100), description: "Tienes " + x.n + " • Oferta " + Math.floor((x.x.value ?? x.x.price ?? 0) * 2.5), value: x.id, emoji: x.x.icon || "💎" })))));
  return i.reply({ embeds: [new EmbedBuilder().setColor(0x24152f).setTitle("🌒 Mercado negro • Comerciante nocturno").setDescription("«No preguntes de dónde vienen estas piezas. Aquí se paga bien…»\n\nCompra mejoras superiores y vende objetos especiales que los tenderos normales no aceptan.").addFields({ name: "💰 Balance", value: u.money.toLocaleString("es-CO") + " monedas", inline: true }, { name: "⏳ Se marcha", value: "<t:" + Math.floor(ctx.config.merchant.guilds[gid].expiresAt/1000) + ":R>", inline: true })], components: rows, ephemeral: true });
}
async function buyMarket(i, ctx) {
  if (!open(ctx, i.guildId)) return err(i, "El comerciante ya se marchó.");
  const p = STOCK.find(x => x.id === i.values[0]), u = ctx.getUser(i.guildId, i.user.id);
  if (!p) return err(i, "Mejora desconocida.");
  if (u.money < p.price) return err(i, "No tienes suficientes monedas.");
  if (!p.duration && (u.multiplier ?? 1) >= p.value) return err(i, "Ya tienes un multiplicador igual o superior.");
  u.money -= p.price;
  if (p.duration) {
    const now = Date.now(), active = (u.tempMultiplierEnd ?? 0) > now ? (u.tempMultiplier ?? 1) : 1;
    u.tempMultiplier = Math.max(active, p.value);
    u.tempMultiplierEnd = Math.max(now, u.tempMultiplierEnd ?? 0) + p.duration;
  } else u.multiplier = p.value;
  ctx.saveStatus();
  return i.update({ content: "✅ Compraste **" + p.name + "**. Balance restante: **" + u.money.toLocaleString("es-CO") + "** monedas.", components: [], embeds: [] });
}
async function sellMarket(i, ctx) {
  if (!open(ctx, i.guildId)) return err(i, "El comerciante ya se marchó.");
  const id = i.values[0], u = ctx.getUser(i.guildId, i.user.id), x = itemById(ctx.objects, id), n = u.inventory?.[id] ?? 0;
  if (!x || n < 1) return err(i, "Ya no tienes ese objeto.");
  if (!(x.soulbound || x.blackMarketOnly || (x.value ?? x.price ?? 0) >= 100)) return err(i, "Ese objeto se vende en las tiendas normales.");
  const total = Math.floor((x.value ?? x.price ?? 0) * 2.5) * n;
  delete u.inventory[id]; u.money += total; u.stats ??= { reliquies: 0, sold: 0 }; u.stats.sold = (u.stats.sold ?? 0) + n; ctx.saveStatus();
  return i.update({ content: "🕯️ El comerciante compró **" + n + "× " + x.name + "** por **" + total.toLocaleString("es-CO") + " monedas**.", components: [], embeds: [] });
}
async function trade(i, ctx) {
  const gid = i.guild.id, target = i.options.getUser("usuario", true);
  if (target.bot || target.id === i.user.id) return err(i, "Elige a otra persona del servidor.");
  const targetMember = await i.guild.members.fetch(target.id).catch(() => null);
  if (!targetMember) return err(i, "La otra persona debe pertenecer a este servidor.");
  const offerCoins = Math.max(0, i.options.getInteger("ofrecer_monedas") ?? 0), requestCoins = Math.max(0, i.options.getInteger("solicitar_monedas") ?? 0);
  const offerId = i.options.getString("ofrecer_objeto"), requestId = i.options.getString("solicitar_objeto");
  const offerN = Math.max(1, i.options.getInteger("cantidad_ofrecida") ?? 1), requestN = Math.max(1, i.options.getInteger("cantidad_solicitada") ?? 1);
  const from = ctx.getUser(gid, i.user.id), to = ctx.getUser(gid, target.id);
  if (!offerCoins && !requestCoins && !offerId && !requestId) return err(i, "La propuesta debe incluir monedas u objetos.");
  if (from.money < offerCoins || to.money < requestCoins) return err(i, "El saldo actual no cubre la oferta.");
  const a = offerId ? itemById(ctx.objects, offerId) : null, b = requestId ? itemById(ctx.objects, requestId) : null;
  if (offerId && (!a || a.soulbound || (from.inventory?.[offerId] ?? 0) < offerN)) return err(i, "No tienes el objeto ofrecido o está bloqueado.");
  if (requestId && (!b || b.soulbound || (to.inventory?.[requestId] ?? 0) < requestN)) return err(i, "La otra persona no tiene el objeto solicitado o está bloqueado.");
  ensure(ctx, gid);
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2,7);
  ctx.config.tradeSessions[id] = { guildId:gid, from:i.user.id, to:target.id, offerCoins, requestCoins, offerId:offerId||null, requestId:requestId||null, offerN:offerId?offerN:0, requestN:requestId?requestN:0, offerName:a?.name||"", requestName:b?.name||"", expiresAt:Date.now()+300000 };
  ctx.saveConfig();
  const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("trade_accept:"+id).setLabel("Aceptar").setStyle(ButtonStyle.Success), new ButtonBuilder().setCustomId("trade_reject:"+id).setLabel("Rechazar").setStyle(ButtonStyle.Danger));
  return i.reply({ content:"🤝 **Propuesta de intercambio**\n\n**"+i.user.username+" ofrece:**\n"+offerCoins+" monedas"+(offerId?"\n"+offerN+"× "+a.name:"")+"\n\n**Solicita a "+target.username+":**\n"+requestCoins+" monedas"+(requestId?"\n"+requestN+"× "+b.name:"")+"\n\n"+target+" • Tienes 5 minutos para responder.", components:[row], allowedMentions:{users:[target.id]} });
}
async function tradeResponse(i, ctx, accept) {
  const id=i.customId.split(":")[1], t=ctx.config.tradeSessions?.[id];
  if (!t || t.guildId!==i.guildId || t.expiresAt<=Date.now()) { if(t) delete ctx.config.tradeSessions[id]; ctx.saveConfig(); return i.update({content:"⌛ La propuesta expiró.",components:[]}); }
  if(i.user.id!==t.to) return err(i,"Solo el destinatario puede responder.");
  if(!accept) { delete ctx.config.tradeSessions[id]; ctx.saveConfig(); return i.update({content:"❌ Intercambio rechazado.",components:[]}); }
  const a=ctx.getUser(t.guildId,t.from), b=ctx.getUser(t.guildId,t.to);
  if(a.money<t.offerCoins || b.money<t.requestCoins || (t.offerId&&(a.inventory?.[t.offerId]??0)<t.offerN) || (t.requestId&&(b.inventory?.[t.requestId]??0)<t.requestN)) { delete ctx.config.tradeSessions[id]; ctx.saveConfig(); return i.update({content:"⚠️ El saldo o inventario cambió. No se transfirió nada.",components:[]}); }
  a.money=a.money-t.offerCoins+t.requestCoins; b.money=b.money-t.requestCoins+t.offerCoins;
  if(t.offerId){a.inventory[t.offerId]-=t.offerN;if(!a.inventory[t.offerId])delete a.inventory[t.offerId];b.inventory[t.offerId]=(b.inventory[t.offerId]??0)+t.offerN;}
  if(t.requestId){b.inventory[t.requestId]-=t.requestN;if(!b.inventory[t.requestId])delete b.inventory[t.requestId];a.inventory[t.requestId]=(a.inventory[t.requestId]??0)+t.requestN;}
  delete ctx.config.tradeSessions[id];ctx.saveStatus();ctx.saveConfig();
  return i.update({content:"✅ Intercambio completado. Monedas y objetos transferidos correctamente.",components:[]});
}
async function daily(i,ctx){
  const u=ctx.getUser(i.guild.id,i.user.id),now=Date.now();
  if(now-(u.daily??0)<86400000){const left=86400000-(now-u.daily);return err(i,"⏳ Vuelve en "+Math.floor(left/3600000)+"h "+Math.floor(left%3600000/60000)+"m.");}
  const day=new Date(now).toISOString().slice(0,10),yday=new Date(now-86400000).toISOString().slice(0,10);
  u.dailyStreak=u.dailyDay===yday?(u.dailyStreak??0)+1:1;
  const bonus=Math.min(u.dailyStreak*25,500),coins=150+Math.floor(Math.random()*201)+bonus,xp=50+Math.floor(Math.random()*51)+Math.min(u.dailyStreak*3,100);
  u.money+=coins;u.xp+=xp;u.daily=now;u.dailyDay=day;
  let extra="";if(Math.random()<Math.min(.15+u.dailyStreak*.005,.3)){const x=ctx.getRandomObject();if(x){u.inventory[x.id]=(u.inventory[x.id]??0)+1;u.stats.reliquies=(u.stats.reliquies??0)+1;extra="\nReliquia adicional: "+x.icon+" "+x.name;}}
  ctx.saveStatus();
  return i.reply({embeds:[new EmbedBuilder().setColor(0x8e75d5).setTitle("🎁 Recompensa diaria del Abismo").setDescription("Racha: **"+u.dailyStreak+" día(s)**"+extra).addFields({name:"💰 Monedas",value:"+"+coins,inline:true},{name:"⭐ XP",value:"+"+xp,inline:true},{name:"🔥 Bono",value:"+"+bonus,inline:true})],ephemeral:true});
}
async function shop(i,ctx){
  const u=ctx.getUser(i.guild.id,i.user.id),row=new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId("shop_v2_buy").setPlaceholder("Selecciona una mejora").addOptions([{label:"Multiplicador x1.10",description:"500 XP",value:"1.1"},{label:"Multiplicador x1.25",description:"2.000 XP",value:"1.25"},{label:"Multiplicador x1.50",description:"5.000 XP",value:"1.5"},{label:"Multiplicador x2",description:"10.000 XP",value:"2"},{label:"Multiplicador x3",description:"50.000 XP",value:"3"}]));
  return i.reply({embeds:[new EmbedBuilder().setColor(0x7f6acb).setTitle("🛒 Tienda de expedición • Nareh").setDescription("«Bienvenido, explorador. Administra tu XP; el Abismo siempre exige más.»").addFields({name:"⭐ Tu XP",value:u.xp.toLocaleString("es-CO"),inline:true},{name:"📈 Multiplicador",value:"x"+(u.multiplier??1),inline:true})],components:[row],ephemeral:true});
}
async function buyShop(i,ctx){
  const u=ctx.getUser(i.guildId,i.user.id),m=Number(i.values[0]),prices={1.1:500,1.25:2000,1.5:5000,2:10000,3:50000},price=prices[m];
  if(!price||u.multiplier>=m)return err(i,"Esa mejora no está disponible para tu progreso.");
  if(u.xp<price)return err(i,"Necesitas "+price.toLocaleString("es-CO")+" XP.");
  u.xp-=price;u.multiplier=m;ctx.saveStatus();return i.update({content:"✨ Nareh te entregó el multiplicador permanente x"+m+".",components:[],embeds:[]});
}
async function dashboard(i,ctx){if(!adminCheck(i))return err(i,"🔒 El dashboard es exclusivo para administradores.");guildRanks(ctx,i.guild.id);ctx.saveConfig();return dashboardPanel(i,ctx,"home");}


function guildRanks(ctx,gid){
 ctx.config.rankSettings??={};const keys=ctx.config.ranks||[];const saved=ctx.config.rankSettings[gid]??(ctx.config.rankSettings[gid]={});
 for(const key of keys){saved[key]??={name:ctx.config.roles?.[key]||key,roleId:null,cost:Number(ctx.config.rankCosts?.[key]??0),xpRequired:Number(ctx.config.rankXPRequirements?.[key]??0),enabled:true};saved[key].name??=ctx.config.roles?.[key]||key;saved[key].cost=Number(saved[key].cost??ctx.config.rankCosts?.[key]??0);saved[key].xpRequired=Number(saved[key].xpRequired??ctx.config.rankXPRequirements?.[key]??0);saved[key].enabled=saved[key].enabled!==false;}
 return keys.map(key=>({key,...saved[key]}));
}
function adminCheck(i){return Boolean(i.memberPermissions?.has("Administrator")||i.user.id===OWNER_ID);}
function dashboardRows(ownerId,section,ctx,gid,rankKey){
 const rows=[];rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId("bel_dashboard:"+ownerId).setPlaceholder("🧭 Ir a una sección").addOptions([{label:"Resumen",value:"home",emoji:"🏠"},{label:"Canales",value:"channels",emoji:"📡"},{label:"Rangos",value:"ranks",emoji:"🏆"},{label:"Economía",value:"economy",emoji:"💰"},{label:"Tiendas y mercado",value:"shops",emoji:"🛒"},{label:"Prefijos",value:"prefix",emoji:"⌨️"}])));
 if(section==="channels"){
  for(const [key,label,emoji] of [["reliquies","Canal de aparición de reliquias","💎"],["rankup","Canal de anuncios de ascenso","🏆"],["tops","Canal del ranking automático","📊"]])rows.push(new ActionRowBuilder().addComponents(new ChannelSelectMenuBuilder().setCustomId("bel_dash_channel:"+ownerId+":"+key).setPlaceholder(emoji+" "+label).addChannelTypes(ChannelType.GuildText).setMinValues(1).setMaxValues(1)));
  rows.push(new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("bel_dash_clear:"+ownerId+":reliquies").setEmoji("🗑️").setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId("bel_dash_clear:"+ownerId+":rankup").setEmoji("🏆").setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId("bel_dash_clear:"+ownerId+":tops").setEmoji("📊").setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId("bel_dash_home:"+ownerId).setEmoji("🏠").setStyle(ButtonStyle.Secondary)));
 }else if(section==="ranks"){
  const ranks=guildRanks(ctx,gid);rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId("bel_dash_rank:"+ownerId).setPlaceholder("🏅 Selecciona el rango que quieres editar").addOptions(ranks.slice(0,25).map(r=>({label:r.name.slice(0,100),value:r.key,description:fmt(r.cost)+" monedas · "+fmt(r.xpRequired)+" XP",emoji:"🏅"})))));
  const selected=ranks.find(r=>r.key===rankKey)||ranks[0];if(selected){rows.push(new ActionRowBuilder().addComponents(new RoleSelectMenuBuilder().setCustomId("bel_dash_role:"+ownerId+":"+selected.key).setPlaceholder("🎭 Asignar rol de Discord a "+selected.name).setMinValues(1).setMaxValues(1)));rows.push(new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("bel_dash_rank_edit:"+ownerId+":"+selected.key).setEmoji("✏️").setStyle(ButtonStyle.Primary),new ButtonBuilder().setCustomId("bel_dash_roleclear:"+ownerId+":"+selected.key).setEmoji("🗑️").setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId("bel_dash_rank_toggle:"+ownerId+":"+selected.key).setEmoji(selected.enabled?"🟢":"🔴").setStyle(ButtonStyle.Secondary)));}
 }else if(section==="shops")rows.push(new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("bel_dash_market_edit:"+ownerId).setEmoji("⚙️").setStyle(ButtonStyle.Primary)));
 else if(section==="prefix")rows.push(new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("bel_dash_prefix_edit:"+ownerId).setEmoji("✏️").setStyle(ButtonStyle.Primary)));
 if(section!=="channels")rows.push(new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("bel_dash_home:"+ownerId).setEmoji("🏠").setStyle(ButtonStyle.Secondary)));return rows;
}
async function dashboardPanel(i,ctx,section="home",rankKey=null,update=false){
 const gid=i.guild.id,owner=i.user.id,channels=ctx.config.channels?.[gid]||{};let title="🌌 Belaft · Panel de administración",description="Centro de configuración del servidor. Elegí una categoría para administrar los sistemas de economía y progresión.\n\n🔒 Panel privado para administradores.";
 const embed=new EmbedBuilder().setColor(0x554080);
 if(section==="channels"){title="📡 Belaft · Canales";description="💎 Aparición de reliquias: "+(channels.reliquies?"<#"+channels.reliquies+">":"No configurado")+"\n🏆 Anuncios de ascenso: "+(channels.rankup?"<#"+channels.rankup+">":"No configurado")+"\n📊 Ranking automático: "+(channels.tops?"<#"+channels.tops+">":"No configurado")+"\n\nSeleccioná cada canal. Los cambios se guardan por separado para este servidor.";}
 else if(section==="ranks"){title="🏆 Belaft · Rangos";const ranks=guildRanks(ctx,gid),selected=ranks.find(r=>r.key===rankKey)||ranks[0];description="Rangos editables:\n"+ranks.map(r=>(r.enabled?"🟢":"🔴")+" **"+r.name+"** — "+fmt(r.cost)+" monedas · "+fmt(r.xpRequired)+" XP"+(r.roleId?" · <@&"+r.roleId+">":" · Sin rol asignado")).join("\n");if(selected)description+="\n\nEditando: **"+selected.name+"**\nCosto: "+fmt(selected.cost)+" monedas\nXP requerido: "+fmt(selected.xpRequired)+"\nRol: "+(selected.roleId?"<@&"+selected.roleId+">":"No asignado")+"\nEstado: "+(selected.enabled?"Activado":"Desactivado")+"\n\nElegí el rango, asigná su rol y usa ✏️ para editar nombre, costo y XP.";}
 else if(section==="economy"){title="💰 Belaft · Economía";description="Los saldos, XP, bolsas y compras se guardan por servidor.\n\n/setmoney — establecer saldo de un miembro.\n/setxp — establecer experiencia.\n/setrank y /delrank — administrar rangos de miembros.\n\nLos datos personales de jugadores no aparecen en este panel.";}
 else if(section==="shops"){title="🛒 Belaft · Tiendas y mercado";const chance=Number(ctx.config.merchant?.spawnChances?.[gid]??ctx.config.merchant?.spawnChance??0.003),zone=ctx.config.merchant?.timeZones?.[gid]||"America/Bogota";description="Mercado negro: "+(ctx.config.merchant?.nightOnly===false?"Horario libre":"Solo de noche")+"\nProbabilidad por mensaje: "+(chance*100).toFixed(2)+"%\nZona horaria: "+zone+"\nDuración de aparición: 10 minutos\n\nUsá ⚙️ para editar probabilidad y zona horaria.";}
 else if(section==="prefix"){title="⌨️ Belaft · Prefijos";const prefixes=ctx.config.prefixes?.[gid]||["f:","f!"];description="Prefijos actuales: "+prefixes.map(p=>"["+p+"]").join(", ")+"\n\nUsá ✏️ para agregar o quitar un prefijo. La configuración es independiente por servidor.";}
 embed.setTitle(title).setDescription(description).setFooter({text:"Belaft · Configuración independiente por servidor"});
 const payload={embeds:[embed],components:dashboardRows(owner,section,ctx,gid,rankKey),ephemeral:true};return update?i.update(payload):i.reply(payload);
}
async function rankupV2(i,ctx){
 const gid=i.guild.id,u=ctx.getUser(gid,i.user.id),ranks=guildRanks(ctx,gid),member=await i.guild.members.fetch(i.user.id).catch(()=>null);if(!member)return err(i,"No pude obtener tu miembro del servidor.");
 let index=Number(u.rank)||0;for(let n=ranks.length-1;n>=0;n--){const r=ranks[n],role=r.roleId?i.guild.roles.cache.get(r.roleId):i.guild.roles.cache.find(z=>z.name.toLowerCase()===r.name.toLowerCase());if(role&&member.roles.cache.has(role.id)){index=n;break;}}
 if(index>=ranks.length-1)return err(i,"🏆 Ya alcanzaste el rango máximo disponible.");const next=ranks[index+1];if(!next||!next.enabled)return err(i,"⛔ El siguiente rango está desactivado por la administración.");
 const role=next.roleId?i.guild.roles.cache.get(next.roleId):i.guild.roles.cache.find(z=>z.name.toLowerCase()===next.name.toLowerCase());if(!role)return err(i,"El rango **"+next.name+"** todavía no tiene un rol asignado. Configuralo en /dashboard → Rangos.");const botMember=i.guild.members.me;if(role.managed||!botMember||role.position>=botMember.roles.highest.position)return err(i,"El bot no puede asignar ese rol. Revisá la posición de su rol.");
 const cost=Math.max(0,Number(next.cost)||0),xp=Math.max(0,Number(next.xpRequired)||0);if(u.xp<xp)return err(i,"⭐ Necesitás "+fmt(xp)+" XP. Tenés "+fmt(u.xp)+".");if(u.money<cost)return err(i,"💰 Necesitás "+fmt(cost)+" monedas. Tu saldo es "+fmt(u.money)+".");
 await member.roles.add(role,"Ascenso comprado en Belaft");const old=ranks[index],oldRole=old?(old.roleId?i.guild.roles.cache.get(old.roleId):i.guild.roles.cache.find(z=>z.name.toLowerCase()===old.name.toLowerCase())):null;if(oldRole&&oldRole.id!==role.id)await member.roles.remove(oldRole,"Actualización de rango en Belaft").catch(()=>{});
 u.money-=cost;u.rank=index+1;u.rankKey=next.key;ctx.saveStatus();const channelId=ctx.config.channels?.[gid]?.rankup;if(channelId){const ch=await i.guild.channels.fetch(channelId).catch(()=>null);if(ch?.isTextBased())await ch.send({content:"🎉 "+i.user+" ha comprado un nuevo rango.",embeds:[new EmbedBuilder().setColor(0x8e75d5).setTitle("🏆 ¡Ascenso conseguido!").setDescription(i.user+" ha avanzado en su expedición por el Abismo.").setThumbnail(i.user.displayAvatarURL({size:512})).addFields({name:"🎖️ Nuevo rango",value:next.name,inline:true},{name:"💰 Precio",value:fmt(cost)+" monedas",inline:true})],allowedMentions:{users:[i.user.id]}}).catch(()=>{});}
 return i.reply({embeds:[new EmbedBuilder().setColor(0x8e75d5).setTitle("🎉 ¡Nuevo rango!").setDescription("Ahora tu rango es **"+next.name+"**.").addFields({name:"💰 Gastado",value:fmt(cost),inline:true},{name:"🪙 Saldo restante",value:fmt(u.money),inline:true})],ephemeral:true});
}

const RARITY={class4:{name:"Común",emoji:"⚪",color:0x9aa0a6},class3:{name:"Poco común",emoji:"🟢",color:0x57f287},class2:{name:"Rara",emoji:"🔵",color:0x3498db},class1:{name:"Épica",emoji:"🟣",color:0x9b59b6},special:{name:"Legendaria",emoji:"🟠",color:0xe67e22},ultra:{name:"Mítica",emoji:"🌟",color:0xf1c40f}};
const BOXES=[{id:"scout",name:"Caja de explorador",emoji:"📦",price:2500,desc:"Reliquias comunes y poco comunes.",odds:[["class4",50],["class3",35],["class2",13],["class1",2]]},{id:"relic",name:"Caja de reliquias",emoji:"🎁",price:12000,desc:"Una selección de reliquias raras y épicas.",odds:[["class3",35],["class2",40],["class1",22],["special",3]]},{id:"abyss",name:"Cofre abisal",emoji:"🌌",price:50000,desc:"Puede contener reliquias legendarias e incluso míticas.",odds:[["class2",30],["class1",45],["special",22],["ultra",3]]}];
const fmt=n=>Number(n||0).toLocaleString("es-CO");
const effectiveMultiplier=u=>(u.tempMultiplierEnd||0)>Date.now()?Math.max(u.multiplier||1,u.tempMultiplier||1):(u.multiplier||1);
const ownedItems=(ctx,u)=>Object.entries(u.inventory||{}).map(([id,amount])=>({id,amount:Number(amount)||0,item:itemById(ctx.objects,id)})).filter(x=>x.amount>0&&x.item).sort((a,b)=>(b.item.value??b.item.price??0)-(a.item.value??a.item.price??0));
const rankName=(ctx,u,gid)=>{const ranks=guildRanks(ctx,gid||"");const r=ranks[Math.max(0,Math.min(Number(u.rank)||0,ranks.length-1))];return r?.name||"Bell";};
async function bagPage(i,ctx,page=0,update=false){
 const u=ctx.getUser(i.guild.id,i.user.id),entries=ownedItems(ctx,u),size=5,pages=Math.max(1,Math.ceil(entries.length/size));page=Math.max(0,Math.min(page,pages-1));
 const total=entries.reduce((n,x)=>n+x.amount,0),value=entries.reduce((n,x)=>n+Math.floor((x.item.value??x.item.price??0)*effectiveMultiplier(u))*x.amount,0);
 const crates=BOXES.map(b=>(u.crates?.[b.id]||0)>0?b.emoji+" "+b.name+": **"+u.crates[b.id]+"**":null).filter(Boolean);
 const desc=entries.length?entries.slice(page*size,(page+1)*size).map(x=>{const rarity=RARITY[x.id.split(":")[0]]||RARITY.class4,sell=Math.floor((x.item.value??x.item.price??0)*effectiveMultiplier(u));return rarity.emoji+" **"+x.item.name+"** ×"+x.amount+"\n"+(x.item.description||"Sin descripción disponible.")+"\n"+x.id+" · Venta: **"+fmt(sell)+"** c/u"+(x.item.soulbound?" · 🔒 No vendible":"");}).join("\n\n"):"Todavía no has encontrado reliquias.\n\nExplora el Abismo, reclama tu recompensa diaria o abre una caja para conseguir tus primeros objetos.";
 const embed=new EmbedBuilder().setColor(0x6650a4).setAuthor({name:i.user.username,iconURL:i.user.displayAvatarURL()}).setTitle("🎒 Bolsa del explorador").setDescription(desc).addFields({name:"📦 Objetos",value:fmt(total),inline:true},{name:"💰 Valor estimado",value:fmt(value),inline:true},{name:"📈 Multiplicador",value:"x"+effectiveMultiplier(u),inline:true});
 if(crates.length)embed.addFields({name:"🎁 Cajas guardadas",value:crates.join("\n")});embed.setFooter({text:"Página "+(page+1)+"/"+pages+" · Los objetos bloqueados no se pueden vender"});
 const row=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("inv_page:"+i.user.id+":"+(page-1)).setEmoji("⬅️").setStyle(ButtonStyle.Secondary).setDisabled(page===0),new ButtonBuilder().setCustomId("inv_page:"+i.user.id+":"+(page+1)).setEmoji("➡️").setStyle(ButtonStyle.Secondary).setDisabled(page>=pages-1));
 const payload={embeds:[embed],components:[row],ephemeral:true};return update?i.update(payload):i.reply(payload);
}
async function sellMenu(i,ctx){
 const u=ctx.getUser(i.guild.id,i.user.id),list=ownedItems(ctx,u).filter(x=>!x.item.soulbound);if(!list.length)return err(i,"No tienes objetos que puedan venderse. Las reliquias bloqueadas no se pueden vender.");
 const options=list.slice(0,25).map(x=>({label:x.item.name.slice(0,100),description:"Tienes "+x.amount+" · "+fmt(Math.floor((x.item.value??x.item.price??0)*effectiveMultiplier(u)))+" monedas c/u",value:x.id,emoji:x.item.icon||"💎"}));
 const row=new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId("sell_v2:"+i.user.id).setPlaceholder("Elige la reliquia que quieres vender").addOptions(options));
 return i.reply({embeds:[new EmbedBuilder().setColor(0x2e9d70).setTitle("💰 Venta de reliquias").setDescription("Selecciona un objeto para vender una unidad. Para vender todo lo permitido, usa /sell con la opción Todo.")],components:[row],ephemeral:true});
}
async function sellSelected(i,ctx){
 const id=i.values[0],u=ctx.getUser(i.guild.id,i.user.id),x=itemById(ctx.objects,id),amount=u.inventory?.[id]??0;if(!x||amount<1)return err(i,"Ese objeto ya no está en tu inventario.");if(x.soulbound)return err(i,"🔒 Esta reliquia está vinculada y no puede venderse.");
 const price=Math.floor((x.value??x.price??0)*effectiveMultiplier(u));u.inventory[id]-=1;if(u.inventory[id]<=0)delete u.inventory[id];u.money+=price;u.stats??={reliquies:0,sold:0};u.stats.sold=(u.stats.sold??0)+1;ctx.saveStatus();
 return i.update({embeds:[new EmbedBuilder().setColor(0x2e9d70).setTitle("✨ Venta completada").setDescription((x.icon||"💎")+" **"+x.name+"**\nHas recibido **"+fmt(price)+" monedas**.").addFields({name:"Nuevo balance",value:fmt(u.money)+" monedas",inline:true},{name:"Restantes",value:String(u.inventory[id]||0),inline:true})],components:[]});
}
async function sellAll(i,ctx){
 const u=ctx.getUser(i.guild.id,i.user.id);let total=0,count=0;for(const x of ownedItems(ctx,u)){if(x.item.soulbound)continue;const price=Math.floor((x.item.value??x.item.price??0)*effectiveMultiplier(u));total+=price*x.amount;count+=x.amount;delete u.inventory[x.id];}
 if(!count)return err(i,"No tienes reliquias vendibles. Los objetos vinculados se conservan.");u.money+=total;u.stats??={reliquies:0,sold:0};u.stats.sold=(u.stats.sold??0)+count;ctx.saveStatus();
 return i.reply({embeds:[new EmbedBuilder().setColor(0x2e9d70).setTitle("💰 Venta completada").setDescription("Vendiste **"+count+" objetos** y recibiste **"+fmt(total)+" monedas**.").addFields({name:"Balance actual",value:fmt(u.money)+" monedas",inline:true},{name:"Multiplicador",value:"x"+effectiveMultiplier(u),inline:true})],ephemeral:true});
}
function rollCrate(ctx,box){let roll=Math.random()*100,category=box.odds[box.odds.length-1][0];for(const entry of box.odds){roll-=entry[1];if(roll<0){category=entry[0];break;}}const pool=ctx.objects[category]||[];if(!pool.length)return ctx.getRandomObject();const item=pool[Math.floor(Math.random()*pool.length)];return {...item,id:category+":"+item.name,category};}
async function cratesMenu(i,ctx){
 const u=ctx.getUser(i.guild.id,i.user.id);u.crates??={};const options=[];for(const b of BOXES){options.push({label:"Comprar: "+b.name,description:(fmt(b.price)+" monedas · "+b.desc).slice(0,100),value:"buy:"+b.id,emoji:b.emoji});options.push({label:"Abrir: "+b.name,description:"Tienes "+(u.crates[b.id]||0)+" caja(s)",value:"open:"+b.id,emoji:"🔓"});}
 const row=new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId("crates_menu:"+i.user.id).setPlaceholder("Comprar o abrir una caja").addOptions(options));
 const embed=new EmbedBuilder().setColor(0x7654a8).setTitle("🎁 Cámara de cajas del Abismo").setDescription("Cada apertura entrega un objeto aleatorio. Ninguna caja garantiza una rareza concreta.").addFields(...BOXES.map(b=>({name:b.emoji+" "+b.name+" · "+fmt(b.price)+" monedas",value:b.desc+"\nProbabilidades: "+b.odds.map(o=>(RARITY[o[0]]?.name||o[0])+" "+o[1]+"%").join(" · ")+"\nGuardadas: **"+(u.crates[b.id]||0)+"**"})),{name:"💰 Tu balance",value:fmt(u.money)+" monedas",inline:true});
 return i.reply({embeds:[embed],components:[row],ephemeral:true});
}
async function crateAction(i,ctx){
 const parts=i.values[0].split(":"),action=parts[0],id=parts[1],box=BOXES.find(x=>x.id===id),u=ctx.getUser(i.guild.id,i.user.id);if(!box)return err(i,"Esa caja ya no está disponible.");u.crates??={};
 if(action==="buy"){if(u.money<box.price)return err(i,"Necesitas "+fmt(box.price)+" monedas. Tu balance es "+fmt(u.money)+".");u.money-=box.price;u.crates[id]=(u.crates[id]||0)+1;u.stats??={reliquies:0,sold:0};u.stats.boxesBought=(u.stats.boxesBought||0)+1;ctx.saveStatus();return i.update({embeds:[new EmbedBuilder().setColor(0x57a773).setTitle("🛍️ Caja adquirida").setDescription("Compraste "+box.emoji+" **"+box.name+"**.\nCajas guardadas: **"+u.crates[id]+"**\nBalance restante: **"+fmt(u.money)+" monedas**").setFooter({text:"Usa /crates cuando quieras abrirla."})],components:[]});}
 if(action==="open"){if((u.crates[id]||0)<1)return err(i,"No tienes esa caja. Puedes comprarla desde este mismo menú.");const reward=rollCrate(ctx,box);if(!reward)return err(i,"No se pudo generar el premio. Inténtalo de nuevo.");u.crates[id]-=1;if(u.crates[id]<=0)delete u.crates[id];u.inventory[reward.id]=(u.inventory[reward.id]||0)+1;u.stats??={reliquies:0,sold:0};u.stats.reliquies=(u.stats.reliquies||0)+1;u.stats.boxesOpened=(u.stats.boxesOpened||0)+1;ctx.saveStatus();const rarity=RARITY[reward.category]||RARITY[reward.id.split(":")[0]]||RARITY.class4;
 return i.update({embeds:[new EmbedBuilder().setColor(rarity.color).setTitle("🎉 ¡Caja abierta!").setDescription(box.emoji+" Abriste **"+box.name+"** y encontraste:\n\n# "+(reward.icon||"💎")+" "+reward.name+"\n"+(reward.description||"Una reliquia del Abismo.")).addFields({name:"Rareza",value:rarity.emoji+" "+rarity.name,inline:true},{name:"Valor base",value:fmt(reward.value??reward.price??0)+" monedas",inline:true},{name:"Cajas restantes",value:String(u.crates[id]||0),inline:true}).setFooter({text:"El objeto ya fue añadido a tu inventario."})],components:[]});}
}
async function moneyProfile(i,ctx,target=i.user){
 const u=ctx.getUser(i.guild.id,target.id),ranks=guildRanks(ctx,i.guild.id),rank=ranks[Math.max(0,Math.min(Number(u.rank)||0,ranks.length-1))]||{name:"Bell",key:"bell"};
 const palette={bell:0x8e9aa6,silbato_rojo:0xc94c4c,silbato_azul:0x4287d5,silbato_lunar:0x8b74c8,silbato_negro:0x34343b,silbato_blanco:0xe8e8e8};
 const embed=new EmbedBuilder().setColor(palette[rank.key]??0x6650a4).setAuthor({name:target.username,iconURL:target.displayAvatarURL()}).setTitle("💠 Perfil · "+rank.name).setDescription("Perfil del explorador y su progreso en este servidor.").setThumbnail(target.displayAvatarURL({size:512}))
 .addFields({name:"💰 Monedas",value:fmt(u.money),inline:true},{name:"⭐ Experiencia",value:fmt(u.xp)+" XP",inline:true},{name:"🏅 Rango",value:rank.name,inline:true},{name:"📈 Multiplicador",value:"x"+effectiveMultiplier(u),inline:true},{name:"💎 Reliquias encontradas",value:fmt(u.stats?.reliquies||0),inline:true},{name:"💸 Objetos vendidos",value:fmt(u.stats?.sold||0),inline:true}).setFooter({text:"El diseño de tu perfil evoluciona con tu rango · Datos por servidor."});
 return i.reply({embeds:[embed],ephemeral:true});
}

async function discordInfo(i,kind){
 if(kind==="ping"){
  const ping=Math.max(0,Math.round(i.client.ws.ping||0));
  return i.reply({embeds:[new EmbedBuilder().setColor(0x57a773).setTitle("🏓 Belaft está activo").setDescription("La expedición continúa sin interrupciones.").addFields({name:"🌐 Latencia",value:ping+" ms",inline:true},{name:"⚡ Estado",value:"Operativo",inline:true})],ephemeral:true});
 }
 if(kind==="avatar"){
  const avatar=i.user.displayAvatarURL({size:1024});
  return i.reply({embeds:[new EmbedBuilder().setColor(0x6650a4).setTitle("🖼️ Avatar de "+i.user.username).setImage(avatar).setURL(avatar)],ephemeral:true});
 }
 if(kind==="userinfo"){
  const member=await i.guild.members.fetch(i.user.id).catch(()=>null),created=Math.floor(i.user.createdTimestamp/1000),joined=member?.joinedTimestamp?Math.floor(member.joinedTimestamp/1000):null;
  const roles=member?member.roles.cache.filter(r=>r.id!==i.guild.id).map(r=>r.toString()).slice(0,8):[];
  const embed=new EmbedBuilder().setColor(0x6650a4).setAuthor({name:i.user.tag,iconURL:i.user.displayAvatarURL()}).setTitle("👤 Perfil de Discord").setThumbnail(i.user.displayAvatarURL({size:512})).addFields({name:"🆔 Usuario",value:i.user.id,inline:false},{name:"📅 Cuenta creada",value:"<t:"+created+":D>",inline:true},{name:"📥 Se unió",value:joined?"<t:"+joined+":D>":"No disponible",inline:true},{name:"🎭 Roles",value:roles.length?roles.join(" "):"Sin roles adicionales",inline:false});
  return i.reply({embeds:[embed],ephemeral:true});
 }
 if(kind==="server"){
  const g=i.guild,owner=await g.fetchOwner().catch(()=>null),created=Math.floor(g.createdTimestamp/1000);
  const embed=new EmbedBuilder().setColor(0x6650a4).setTitle("🌐 "+g.name).addFields({name:"👥 Miembros",value:fmt(g.memberCount),inline:true},{name:"💬 Canales",value:fmt(g.channels.cache.size),inline:true},{name:"🎭 Roles",value:fmt(g.roles.cache.size),inline:true},{name:"👑 Propietario",value:owner?owner.user.tag:"No disponible",inline:true},{name:"📅 Creado",value:"<t:"+created+":D>",inline:true},{name:"🆔 ID",value:g.id,inline:true});
  const guildIcon=g.iconURL({size:512});if(guildIcon)embed.setThumbnail(guildIcon);
  return i.reply({embeds:[embed],ephemeral:true});
 }
}

async function userHelp(i){
 const embed=new EmbedBuilder().setColor(0x6650a4).setTitle("📖 Belaft · Guía del explorador").setDescription("Todo lo que necesitas para comenzar tu expedición por el Abismo.")
 .addFields({name:"🧭 Información",value:"/ping · Estado del bot\n/avatar · Tu avatar\n/userinfo · Tu perfil de Discord\n/server · Información del servidor"},{name:"🎒 Reliquias",value:"/bag · Bolsa con páginas\n/sell · Vender objetos\n/crates · Comprar y abrir cajas\n/market · Mercado negro nocturno"},{name:"💰 Economía",value:"/profile · Tu perfil y progreso\n/daily · Recompensa diaria y racha\n/shop · Mejoras de multiplicador\n/trade · Intercambios seguros\n/rankup · Ascender de rango\n/redeem · Canjear un código"},{name:"⌨️ Prefijos",value:"También puedes usar f: o f! antes de los comandos compatibles. Cada servidor puede configurar sus propios prefijos."}).setFooter({text:"Belaft · Made in Abyss RPG"});return i.reply({embeds:[embed],ephemeral:true});
}

export async function handleV2Slash(i,ctx){
  if(!i.isChatInputCommand()||!i.guild)return false;
  switch(i.commandName){
    case "ping":await discordInfo(i,"ping");return true;
    case "avatar":await discordInfo(i,"avatar");return true;
    case "userinfo":await discordInfo(i,"userinfo");return true;
    case "server":await discordInfo(i,"server");return true;
    case "help":await userHelp(i);return true;
    case "bag":await bagPage(i,ctx,0,false);return true;
    case "sell":{const mode=i.options.getString("modo",true);if(mode==="all")await sellAll(i,ctx);else await sellMenu(i,ctx);return true;}
    case "profile":{const target=i.options.getUser("usuario")||i.user;await moneyProfile(i,ctx,target);return true;}
    case "crates":await cratesMenu(i,ctx);return true;
    case "market":await market(i,ctx);return true;
    case "trade":await trade(i,ctx);return true;
    case "daily":await daily(i,ctx);return true;
    case "shop":await shop(i,ctx);return true;
    case "dashboard":await dashboard(i,ctx);return true;
    case "rankup":await rankupV2(i,ctx);return true;
    case "setchannelreliquies":
    case "setchannelrankup":
    case "setchanneltop":{if(!adminCheck(i))return err(i,"Solo administradores pueden configurar canales.");const key=i.commandName==="setchannelreliquies"?"reliquies":i.commandName==="setchannelrankup"?"rankup":"tops";const row=new ActionRowBuilder().addComponents(new ChannelSelectMenuBuilder().setCustomId("bel_dash_channel:"+i.user.id+":"+key).setPlaceholder("📡 Selecciona el canal").addChannelTypes(ChannelType.GuildText));const current=ctx.config.channels?.[i.guild.id]?.[key];return i.reply({content:"Canal actual: "+(current?"<#"+current+">":"No configurado")+"\nSelecciona el nuevo canal.",components:[row],ephemeral:true});}
    case "prefix":{
      if(!i.memberPermissions?.has("Administrator")&&i.user.id!==OWNER_ID){await err(i,"Solo administradores pueden configurar prefijos.");return true;}
      ensure(ctx,i.guild.id);const action=i.options.getString("accion",true),value=i.options.getString("prefijo"),list=ctx.config.prefixes[i.guild.id];
      if(action==="list")await i.reply({content:"Prefijos: "+list.map(p=>"["+p+"]").join(", "),ephemeral:true});
      else if(action==="add"){if(!value||value.length>5||/\s/.test(value)||list.includes(value)||list.length>=5)await err(i,"Prefijo inválido o límite de cinco alcanzado.");else{list.push(value);ctx.saveConfig();await i.reply({content:"✅ Prefijo añadido: "+value,ephemeral:true});}}
      else if(action==="remove"){if(!value||!list.includes(value)||list.length<=1)await err(i,"No se puede quitar ese prefijo; debe quedar al menos uno.");else{ctx.config.prefixes[i.guild.id]=list.filter(p=>p!==value);ctx.saveConfig();await i.reply({content:"✅ Prefijo eliminado.",ephemeral:true});}}
      return true;
    }
    default:return false;
  }
}
export async function handleV2Component(i,ctx){
 if(!i.guild)return false;
 const owner=(id)=>id===i.user.id;
 if(i.isStringSelectMenu()&&i.customId.startsWith("bel_dashboard:")){
  const id=i.customId.split(":")[1];if(!owner(id))return err(i,"Este panel pertenece a otra persona.");if(!adminCheck(i))return err(i,"Solo administradores pueden usar el dashboard.");
  await dashboardPanel(i,ctx,i.values[0],null,true);return true;
 }
 if(i.isStringSelectMenu()&&i.customId.startsWith("bel_dash_rank:")){
  const id=i.customId.split(":")[1];if(!owner(id)||!adminCheck(i))return err(i,"No tienes acceso a este panel.");await dashboardPanel(i,ctx,"ranks",i.values[0],true);return true;
 }
 if(i.isChannelSelectMenu()&&i.customId.startsWith("bel_dash_channel:")){
  const p=i.customId.split(":"),id=p[1],key=p[2];if(!owner(id)||!adminCheck(i))return err(i,"No tienes acceso a este panel.");
  ctx.config.channels??={};ctx.config.channels[i.guild.id]??={};ctx.config.channels[i.guild.id][key]=i.values[0];ctx.saveConfig();await dashboardPanel(i,ctx,"channels",null,true);return true;
 }
 if(i.isRoleSelectMenu()&&i.customId.startsWith("bel_dash_role:")){
  const p=i.customId.split(":"),id=p[1],key=p[2];if(!owner(id)||!adminCheck(i))return err(i,"No tienes acceso a este panel.");
  guildRanks(ctx,i.guild.id);ctx.config.rankSettings[i.guild.id][key].roleId=i.values[0];ctx.saveConfig();await dashboardPanel(i,ctx,"ranks",key,true);return true;
 }
 if(i.isButton()&&i.customId.startsWith("bel_dash_")){
  const p=i.customId.split(":"),id=p[1],action=p[0];if(!owner(id)||!adminCheck(i))return err(i,"No tienes acceso a este panel.");
  if(action==="bel_dash_home"){await dashboardPanel(i,ctx,"home",null,true);return true;}
  if(action==="bel_dash_clear"){const key=p[2];ctx.config.channels??={};ctx.config.channels[i.guild.id]??={};delete ctx.config.channels[i.guild.id][key];ctx.saveConfig();await dashboardPanel(i,ctx,"channels",null,true);return true;}
  if(action==="bel_dash_rank_edit"){
   const key=p[2],r=guildRanks(ctx,i.guild.id).find(x=>x.key===key);if(!r)return err(i,"Rango no encontrado.");
   const modal=new ModalBuilder().setCustomId("bel_dash_rank_modal:"+id+":"+key).setTitle("Editar rango");
   modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("name").setLabel("Nombre del rango").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(70).setValue(r.name)),new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("cost").setLabel("Costo en monedas").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12).setValue(String(r.cost))),new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("xp").setLabel("XP mínimo requerido").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12).setValue(String(r.xpRequired))));await i.showModal(modal);return true;
  }
  if(action==="bel_dash_roleclear"){const key=p[2];guildRanks(ctx,i.guild.id);ctx.config.rankSettings[i.guild.id][key].roleId=null;ctx.saveConfig();await dashboardPanel(i,ctx,"ranks",key,true);return true;}
  if(action==="bel_dash_rank_toggle"){const key=p[2],r=guildRanks(ctx,i.guild.id).find(x=>x.key===key);if(r){ctx.config.rankSettings[i.guild.id][key].enabled=!r.enabled;ctx.saveConfig();}await dashboardPanel(i,ctx,"ranks",key,true);return true;}
  if(action==="bel_dash_market_edit"){
   const chance=Number(ctx.config.merchant?.spawnChances?.[i.guild.id]??ctx.config.merchant?.spawnChance??0.003),zone=ctx.config.merchant?.timeZones?.[i.guild.id]||"America/Bogota",modal=new ModalBuilder().setCustomId("bel_dash_market_modal:"+id).setTitle("Mercado nocturno");
   modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("chance").setLabel("Probabilidad (0.0001 a 0.02)").setStyle(TextInputStyle.Short).setRequired(true).setValue(String(chance))),new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("zone").setLabel("Zona horaria IANA").setStyle(TextInputStyle.Short).setRequired(true).setValue(zone)));await i.showModal(modal);return true;
  }
  if(action==="bel_dash_prefix_edit"){
   const modal=new ModalBuilder().setCustomId("bel_dash_prefix_modal:"+id).setTitle("Editar prefijos");modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("action").setLabel("Acción: add o remove").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(6)),new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("prefix").setLabel("Prefijo").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(5)));await i.showModal(modal);return true;
  }
 }
 if(i.isModalSubmit()&&i.customId.startsWith("bel_dash_rank_modal:")){
  const p=i.customId.split(":"),id=p[1],key=p[2];if(!owner(id)||!adminCheck(i))return err(i,"No tienes acceso a este panel.");const name=i.fields.getTextInputValue("name").trim(),cost=Number(i.fields.getTextInputValue("cost")),xp=Number(i.fields.getTextInputValue("xp"));
  if(!name||!Number.isSafeInteger(cost)||cost<0||!Number.isSafeInteger(xp)||xp<0)return err(i,"Nombre o cantidades inválidas. Usa enteros iguales o mayores que cero.");guildRanks(ctx,i.guild.id);Object.assign(ctx.config.rankSettings[i.guild.id][key],{name,cost,xpRequired:xp});ctx.saveConfig();await dashboardPanel(i,ctx,"ranks",key,true);return true;
 }
 if(i.isModalSubmit()&&i.customId.startsWith("bel_dash_market_modal:")){
  const id=i.customId.split(":")[1];if(!owner(id)||!adminCheck(i))return err(i,"No tienes acceso a este panel.");const chance=Number(i.fields.getTextInputValue("chance")),zone=i.fields.getTextInputValue("zone").trim();try{new Intl.DateTimeFormat("en-US",{timeZone:zone});}catch{return err(i,"Zona horaria inválida. Usa una zona IANA, por ejemplo America/Bogota.");}
  if(!Number.isFinite(chance)||chance<0.0001||chance>0.02)return err(i,"La probabilidad debe estar entre 0.0001 y 0.02.");ctx.config.merchant??={};ctx.config.merchant.spawnChances??={};ctx.config.merchant.timeZones??={};ctx.config.merchant.spawnChances[i.guild.id]=chance;ctx.config.merchant.timeZones[i.guild.id]=zone;ctx.saveConfig();await dashboardPanel(i,ctx,"shops",null,true);return true;
 }
 if(i.isModalSubmit()&&i.customId.startsWith("bel_dash_prefix_modal:")){
  const id=i.customId.split(":")[1];if(!owner(id)||!adminCheck(i))return err(i,"No tienes acceso a este panel.");ensure(ctx,i.guild.id);const action=i.fields.getTextInputValue("action").trim().toLowerCase(),prefix=i.fields.getTextInputValue("prefix").trim(),list=ctx.config.prefixes[i.guild.id];if(!prefix||/\s/.test(prefix)||prefix.length>5)return err(i,"El prefijo debe tener entre 1 y 5 caracteres y no contener espacios.");
  if(action==="add"){if(list.includes(prefix)||list.length>=5)return err(i,"Ese prefijo ya existe o alcanzaste el límite.");list.push(prefix);}else if(action==="remove"){if(!list.includes(prefix)||list.length<=1)return err(i,"No se puede quitar ese prefijo o debe quedar al menos uno.");ctx.config.prefixes[i.guild.id]=list.filter(x=>x!==prefix);}else return err(i,"La acción debe ser add o remove.");ctx.saveConfig();await dashboardPanel(i,ctx,"prefix",null,true);return true;
 }
 if(i.isButton()&&i.customId.startsWith("inv_page:")){const p=i.customId.split(":");if(p[1]!==i.user.id)return err(i,"Esta bolsa pertenece a otra persona.");await bagPage(i,ctx,Number(p[2])||0,true);return true;}
 if(i.isStringSelectMenu()&&i.customId.startsWith("sell_v2:")){if(i.customId.split(":")[1]!==i.user.id)return err(i,"Este menú pertenece a otra persona.");await sellSelected(i,ctx);return true;}
 if(i.isStringSelectMenu()&&i.customId.startsWith("crates_menu:")){if(i.customId.split(":")[1]!==i.user.id)return err(i,"Este menú pertenece a otra persona.");await crateAction(i,ctx);return true;}
 if(i.isStringSelectMenu()){if(i.customId==="bm_buy"){await buyMarket(i,ctx);return true;}if(i.customId==="bm_sell"){await sellMarket(i,ctx);return true;}if(i.customId==="shop_v2_buy"){await buyShop(i,ctx);return true;}}
 if(i.isButton()){if(i.customId.startsWith("trade_accept:")){await tradeResponse(i,ctx,true);return true;}if(i.customId.startsWith("trade_reject:")){await tradeResponse(i,ctx,false);return true;}}
 return false;
}
export async function handleV2Message(message,ctx){
  if(!message.guild||message.author.bot)return false;
  ensure(ctx,message.guild.id);
  let expired=false;
  for(const [id,t] of Object.entries(ctx.config.tradeSessions)) if(t.expiresAt<=Date.now()){delete ctx.config.tradeSessions[id];expired=true;}
  if(expired)ctx.saveConfig();
  const prefixes=ctx.config.prefixes[message.guild.id],prefix=prefixes.find(p=>message.content.startsWith(p));
  if(prefix){
    const parts=message.content.slice(prefix.length).trim().split(/\s+/),cmd=(parts.shift()||"").toLowerCase(),u=ctx.getUser(message.guild.id,message.author.id);
    if(cmd==="help"){await message.reply("🌌 **Belaft**\nPrefijos: "+prefixes.join(", ")+"\nComandos: help, balance, daily, inventory, crates, shop, sell, market, trade.");return true;}
    if(cmd==="balance"||cmd==="money"){await message.reply("💰 "+u.money.toLocaleString("es-CO")+" monedas • ⭐ "+u.xp.toLocaleString("es-CO")+" XP");return true;}
    if(cmd==="daily"){if(Date.now()-(u.daily??0)<86400000)await message.reply("⏳ Tu daily aún está en enfriamiento.");else{const now=Date.now(),y=new Date(now-86400000).toISOString().slice(0,10);u.dailyStreak=u.dailyDay===y?(u.dailyStreak??0)+1:1;const bonus=Math.min(u.dailyStreak*25,500),coins=150+Math.floor(Math.random()*201)+bonus,xp=50+Math.floor(Math.random()*51)+Math.min(u.dailyStreak*3,100);u.money+=coins;u.xp+=xp;u.daily=now;u.dailyDay=new Date(now).toISOString().slice(0,10);ctx.saveStatus();await message.reply("🎁 Daily: +"+coins+" monedas, +"+xp+" XP • Racha: "+u.dailyStreak+" día(s).");}return true;}
    if(cmd==="bag"||cmd==="inventory"){const lines=ownedItems(ctx,u).slice(0,10).map(x=>(x.item.icon||"💎")+" **"+x.item.name+"** ×"+x.amount+" · "+fmt(x.item.value??x.item.price??0));await message.reply(lines.length?"🎒 **Inventario de "+message.author.username+"**\n"+lines.join("\n"):"🎒 Inventario vacío.");return true;}
    if(cmd==="crates"){await message.reply("🎁 Abre /crates para comprar y abrir cajas interactivas.");return true;}
    if(cmd==="shop"){await message.reply("🛒 Abre /shop para ver las mejoras interactivas.");return true;}
    if(cmd==="sell"){await message.reply("💰 Usa /sell para elegir qué reliquias vender.");return true;}
    if(cmd==="market"){await message.reply(open(ctx,message.guild.id)?"🌒 Mercado abierto. Usa /market.":"🌑 El mercado no está aquí.");return true;}
    if(cmd==="trade"){await message.reply("🤝 Para intercambiar objetos y monedas usa /trade.");return true;}
    if(cmd){await message.reply("Comando desconocido. Usa "+prefix+"help.");return true;}
  }
  if(night(ctx,message.guild.id)&&!open(ctx,message.guild.id)&&(ctx.config.merchant.cooldowns[message.guild.id]??0)<=Date.now()){
    const chance=Number(ctx.config.merchant.spawnChances?.[message.guild.id]??ctx.config.merchant.spawnChance??0.003);
    if(Math.random()<Math.min(Math.max(chance,0.0001),0.02)){
      ctx.config.merchant.guilds[message.guild.id]={expiresAt:Date.now()+600000,channelId:message.channel.id};
      ctx.config.merchant.cooldowns[message.guild.id]=Date.now()+21600000;
      ctx.saveConfig();
      await message.channel.send("🌒 **Una figura encapuchada ha aparecido entre las sombras…**\nEl mercado negro estará disponible durante unos minutos. Usa **/market** antes de que desaparezca.");
    }
  }
  return false;
}
