const { Client, GatewayIntentBits, AuditLogEvent, PermissionsBitField } = require("discord.js");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers
  ]
});

// OWNER IDs
const OWNERS = [
"1497468202492493936","1307665692027388035",
"1422963738205753525"
];

// LOG CHANNEL IDs
const LOG_CHANNEL_IDS = [
"1498901849590206546"
];

// Bad words
const badWords = [
"gomma","punda","thevudiya","sunni","gotha","gay","lesbian",
"fuck","suthu","ass","fucker","umbu","motherfucker","sucker",
"asshole","omala","kuthie","mairu","otha","thevidiya","suck"
];

const messageTracker = new Map();
const channelTracker = new Map();

client.once("ready", () => {
  console.log(`🔥 Security Bot Online as ${client.user.tag}`);
});

// Protected users
function isProtected(member){
  if(OWNERS.includes(member.id)) return true;

  if(
    member.permissions.has(PermissionsBitField.Flags.Administrator) ||
    member.permissions.has(PermissionsBitField.Flags.ManageGuild)
  ) return true;

  return false;
}

// Send logs
async function sendLog(guild,msg){
  for(const id of LOG_CHANNEL_IDS){
    const channel = await guild.channels.fetch(id).catch(()=>null);
    if(channel) channel.send(msg);
  }
}

// Timeout user
async function timeoutUser(member,reason){
  if(!member.moderatable) return;

  await member.timeout(10 * 60 * 1000,reason);

  sendLog(
    member.guild,
`⏳ TIMEOUT
User: ${member.user.tag}
Reason: ${reason}`
  );
}

// Message Protection
client.on("messageCreate", async message => {

  if(!message.guild || message.author.bot) return;

  const member = message.member;

  if(isProtected(member)) return;

  const text = message.content.toLowerCase();

  // LINK RULE
  if(text.includes("http://") || text.includes("https://") || text.includes("www.")){
    await message.delete().catch(()=>{});

    message.channel.send(`🚫 ${message.author}, links are not allowed.`)
      .then(msg => setTimeout(() => msg.delete().catch(()=>{}), 5000));

    sendLog(message.guild, `🔗 Link Deleted | ${message.author.tag}`);
    return;
  }

  // BAD WORD
  if(badWords.some(word => text.includes(word))){
    const bad = badWords.find(word => text.includes(word));

    await message.delete().catch(()=>{});

    message.channel.send(`⚠️ ${message.author}, watch your language.`)
      .then(msg => setTimeout(() => msg.delete().catch(()=>{}), 5000));

    sendLog(message.guild, `⚠️ Bad Word | ${message.author.tag} | ${bad}`);
    return;
  }

  // SPAM
  const id = member.id;

  if(!messageTracker.has(id)) messageTracker.set(id,[]);

  const data = messageTracker.get(id);

  data.push({
    msg: message,
    content: message.content,
    time: Date.now()
  });

  const filtered = data.filter(m => Date.now() - m.time < 5000);

  messageTracker.set(id,filtered);

  // FAST SPAM
  if(filtered.length >= 3){
    for(const m of filtered){
      m.msg.delete().catch(()=>{});
    }

    messageTracker.delete(id);

    message.channel.send(`⚠️ ${message.author}, stop spamming.`)
      .then(msg => setTimeout(() => msg.delete().catch(()=>{}), 5000));

    sendLog(message.guild, `⚠️ Spam | ${message.author.tag}`);
    return;
  }

  // DUPLICATE SPAM
  const same = filtered.filter(m => m.content === message.content);

  if(same.length >= 4){
    for(const m of same){
      m.msg.delete().catch(()=>{});
    }

    messageTracker.delete(id);

    message.channel.send(`⚠️ ${message.author}, duplicate messages not allowed.`)
      .then(msg => setTimeout(() => msg.delete().catch(()=>{}), 5000));

    sendLog(message.guild, `⚠️ Duplicate Spam | ${message.author.tag}`);
    return;
  }

});

// Anti Bot Add (TIMEOUT instead of ban)
client.on("guildMemberAdd", async member => {

  if(!member.user.bot) return;

  const logs = await member.guild.fetchAuditLogs({
    type:AuditLogEvent.BotAdd,
    limit:1
  });

  const entry = logs.entries.first();
  if(!entry) return;

  const executor = await member.guild.members.fetch(entry.executor.id);

  if(isProtected(executor)) return;

  await timeoutUser(executor,"Unauthorized Bot Addition");

  if(member.kickable){
    await member.kick("Unauthorized Bot");
  }

  sendLog(
    member.guild,
`🚨 BOT ADD VIOLATION
Timed Out: ${executor.user.tag}
Removed Bot: ${member.user.tag}`
  );

});

// Channel spam protection (TIMEOUT instead of ban)
async function handleChannel(channel,type){

  const logs = await channel.guild.fetchAuditLogs({
    type: type === "create"
    ? AuditLogEvent.ChannelCreate
    : AuditLogEvent.ChannelDelete,
    limit:1
  });

  const entry = logs.entries.first();
  if(!entry) return;

  const executor = await channel.guild.members.fetch(entry.executor.id);

  if(isProtected(executor)) return;

  if(!channelTracker.has(executor.id)){
    channelTracker.set(executor.id,[]);
  }

  const actions = channelTracker.get(executor.id);

  actions.push(Date.now());

  const filtered = actions.filter(t => Date.now() - t < 5000);

  channelTracker.set(executor.id,filtered);

  if(filtered.length > 3){

    await timeoutUser(executor,"Channel Spam / Abuse");

    sendLog(
      channel.guild,
`📁 CHANNEL ABUSE
User: ${executor.user.tag} timed out`
    );

    channelTracker.delete(executor.id);
  }
}

client.on("channelCreate",c => handleChannel(c,"create"));
client.on("channelDelete",c => handleChannel(c,"delete"));

client.login(process.env.TOKEN);
