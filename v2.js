import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, EmbedBuilder } from "discord.js";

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
async function dashboard(i) {
  const row = new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
    .setCustomId("bel_dashboard")
    .setPlaceholder("Selecciona una sección")
    .addOptions([
      { label: "Economía", value: "economy", emoji: "💰" },
      { label: "Progreso y rangos", value: "progress", emoji: "🏆" },
      { label: "Tiendas y mercado", value: "shops", emoji: "🛒" },
      { label: "Intercambios", value: "trade", emoji: "🤝" }
    ]));
  return i.reply({ embeds: [new EmbedBuilder().setColor(0x554080).setTitle("🌌 Belaft • Panel del explorador").setDescription("Elige una sección para consultar tus sistemas del Abismo.\n\nTus datos y economía son independientes en cada servidor.")], components: [row], ephemeral: true });
}
export async function handleV2Slash(i,ctx){
  if(!i.isChatInputCommand()||!i.guild)return false;
  switch(i.commandName){
    case "market":await market(i,ctx);return true;
    case "trade":await trade(i,ctx);return true;
    case "daily":await daily(i,ctx);return true;
    case "shop":await shop(i,ctx);return true;
    case "dashboard":await dashboard(i);return true;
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
  if(i.isStringSelectMenu() && i.customId==="bel_dashboard"){
    const u=ctx.getUser(i.guild.id,i.user.id), section=i.values[0];
    const pages={
      economy:"💰 Balance: **"+u.money.toLocaleString("es-CO")+"** monedas\n⭐ XP: **"+u.xp.toLocaleString("es-CO")+"**\n📈 Multiplicador: x"+(u.multiplier??1),
      progress:"🏆 Rango actual: "+(u.rank??0)+"\n💎 Reliquias: "+(u.stats?.reliquies??0)+"\n📦 Objetos vendidos: "+(u.stats?.sold??0),
      shops:"🛒 Tienda normal: **/shop**\n🌒 Mercado negro: "+(open(ctx,i.guild.id)?"disponible":"no encontrado; aparece de noche y rara vez")+". Usa **/market** cuando esté abierto.",
      trade:"🤝 Usa **/trade** para crear una propuesta con monedas y objetos. El destinatario debe aceptarla antes de que se transfiera nada."
    };
    await i.update({embeds:[new EmbedBuilder().setColor(0x554080).setTitle("🌌 Belaft • "+section.toUpperCase()).setDescription(pages[section]||"Sección desconocida.")],components:[]});
    return true;
  }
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
    if(cmd==="help"){await message.reply("🌌 **Belaft**\nPrefijos: "+prefixes.join(", ")+"\nComandos: help, balance, daily, inventory, market, trade.");return true;}
    if(cmd==="balance"||cmd==="money"){await message.reply("💰 "+u.money.toLocaleString("es-CO")+" monedas • ⭐ "+u.xp.toLocaleString("es-CO")+" XP");return true;}
    if(cmd==="daily"){if(Date.now()-(u.daily??0)<86400000)await message.reply("⏳ Tu daily aún está en enfriamiento.");else{const now=Date.now(),y=new Date(now-86400000).toISOString().slice(0,10);u.dailyStreak=u.dailyDay===y?(u.dailyStreak??0)+1:1;const bonus=Math.min(u.dailyStreak*25,500),coins=150+Math.floor(Math.random()*201)+bonus,xp=50+Math.floor(Math.random()*51)+Math.min(u.dailyStreak*3,100);u.money+=coins;u.xp+=xp;u.daily=now;u.dailyDay=new Date(now).toISOString().slice(0,10);ctx.saveStatus();await message.reply("🎁 Daily: +"+coins+" monedas, +"+xp+" XP • Racha: "+u.dailyStreak+" día(s).");}return true;}
    if(cmd==="inventory"){const lines=Object.entries(u.inventory||{}).filter(x=>x[1]>0).slice(0,15).map(x=>"• "+x[0]+" ×"+x[1]);await message.reply(lines.length?"🎒 **Inventario**\n"+lines.join("\n"):"🎒 Inventario vacío.");return true;}
    if(cmd==="market"){await message.reply(open(ctx,message.guild.id)?"🌒 Mercado abierto. Usa /market.":"🌑 El mercado no está aquí.");return true;}
    if(cmd==="trade"){await message.reply("🤝 Para intercambiar objetos y monedas usa /trade.");return true;}
    if(cmd){await message.reply("Comando desconocido. Usa "+prefix+"help.");return true;}
  }
  if(night(ctx,message.guild.id)&&!open(ctx,message.guild.id)&&(ctx.config.merchant.cooldowns[message.guild.id]??0)<=Date.now()){
    const chance=Number(ctx.config.merchant.spawnChance??0.003);
    if(Math.random()<Math.min(Math.max(chance,0.0001),0.02)){
      ctx.config.merchant.guilds[message.guild.id]={expiresAt:Date.now()+600000,channelId:message.channel.id};
      ctx.config.merchant.cooldowns[message.guild.id]=Date.now()+21600000;
      ctx.saveConfig();
      await message.channel.send("🌒 **Una figura encapuchada ha aparecido entre las sombras…**\nEl mercado negro estará disponible durante unos minutos. Usa **/market** antes de que desaparezca.");
    }
  }
  return false;
}
