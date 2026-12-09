// © 2026 STUDIO27F สงวนลิขสิทธิ์ (All rights reserved)
// เซิร์ฟเวอร์เล็กๆ ที่ถือ API key ไว้เอง ผู้ใช้ไม่ต้องใส่คีย์
const http = require("http"), fs = require("fs"), path = require("path");

const PORT = process.env.PORT || 3000;
// เลือกผู้ให้บริการ AI: gemini (Google) | openai | anthropic  ตั้ง AI_PROVIDER เอง หรือปล่อยให้เลือกตามคีย์ที่ตั้งไว้
const PROVIDER = (process.env.AI_PROVIDER || (process.env.OPENAI_API_KEY && !process.env.GEMINI_API_KEY ? "openai" : process.env.ANTHROPIC_API_KEY && !process.env.GEMINI_API_KEY ? "anthropic" : "gemini")).toLowerCase();
const KEY = PROVIDER === "gemini" ? process.env.GEMINI_API_KEY : PROVIDER === "openai" ? process.env.OPENAI_API_KEY : process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.MODEL || { gemini: "gemini-2.5-flash-lite", openai: "gpt-4o-mini", anthropic: "claude-haiku-5-5" }[PROVIDER];
const PER_MIN = +process.env.RATE_PER_MIN || 0;      // ต่อ IP ต่อนาที (0 = ไม่จำกัด)
const DAILY_IP = +process.env.DAILY_PER_IP || 0;   // ต่อ IP ต่อวัน (0 = ไม่จำกัด)
const DAILY_ALL = +process.env.DAILY_TOTAL || 0;  // ทั้งเว็บต่อวัน (0 = ไม่จำกัด)

const LANGS = { th: "Thai", en: "English", ja: "Japanese", zh: "Simplified Chinese", ko: "Korean",
  vi: "Vietnamese", id: "Indonesian", fr: "French", de: "German", es: "Spanish" };
const ORIGIN = process.env.ALLOW_ORIGIN || "*";      // โดเมนที่อนุญาตให้เรียกใช้จากหน้าเว็บที่โฮสต์ที่อื่น
const CORS = { "access-control-allow-origin": ORIGIN, "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET,POST,OPTIONS" };
const html = fs.readFileSync(path.join(__dirname, "index.html"));

const today = () => new Date().toISOString().slice(0, 10);
const hits = new Map(), daily = new Map();
let day = today(), total = 0;

function allow(ip) {
  const now = Date.now();
  if (today() !== day) { day = today(); daily.clear(); total = 0; }
  if ((DAILY_ALL && total >= DAILY_ALL) || (DAILY_IP && (daily.get(ip) || 0) >= DAILY_IP)) return 503;
  const arr = (hits.get(ip) || []).filter(t => now - t < 60000);
  if (PER_MIN && arr.length >= PER_MIN) { hits.set(ip, arr); return 429; }
  arr.push(now); hits.set(ip, arr);
  daily.set(ip, (daily.get(ip) || 0) + 1); total++;
  return 200;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, a] of hits) if (!a.some(t => now - t < 60000)) hits.delete(ip);
}, 300000).unref();

function send(res, code, obj) {
  res.writeHead(code, { ...CORS, "content-type": "application/json" });
  res.end(JSON.stringify(obj));
}
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on("data", d => { n += d.length; if (n > max) { reject(new Error("too big")); req.destroy(); } else chunks.push(d); });
    req.on("end", () => resolve(Buffer.concat(chunks).toString()));
    req.on("error", reject);
  });
}
// แปลงสตรีมของ Gemini/OpenAI ให้เป็นรูปแบบเดียวกับที่หน้าเว็บอ่านอยู่แล้ว
async function pipeSSE(up, res, extract) {
  const dec = new TextDecoder(); let buf = "";
  for await (const chunk of up.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      try {
        const t = extract(JSON.parse(data));
        if (t) res.write("data: " + JSON.stringify({ type: "content_block_delta", delta: { text: t } }) + "\n\n");
      } catch (_) {}
    }
  }
}
function promptFor(name) {
  return "Read all text visible in this photo and translate it into " + name + ". Detect the source language yourself. " +
    "Output only the translation, one line per text block, in reading order from top to bottom. Keep it short and natural. " +
    "Do not explain and do not repeat the original. If the text is already in " + name + ", copy it as is. " +
    "The image may be blurry, dark, tilted or partly cut off: still read and translate whatever letters you can make out, even a few words, and never ask for a better photo. " +
    "If there is no readable text at all, output a single hyphen.";
}

http.createServer(async (req, res) => {
  try {
    if (req.method === "GET" && (req.url === "/" || req.url.startsWith("/?"))) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "permissions-policy": "camera=(self)", "cache-control": "no-cache" });
      return res.end(html);
    }
    if (req.method === "OPTIONS") { res.writeHead(204, CORS); return res.end(); }
    if (req.method === "GET" && req.url === "/healthz") { res.writeHead(200, CORS); return res.end("ok"); }

    if (req.method === "POST" && req.url === "/api/translate") {
      if (!KEY) return send(res, 500, { error: "no_key" });
      const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress;
      const st = allow(ip);
      if (st !== 200) return send(res, st, { error: "limit" });

      let body;
      try { body = JSON.parse(await readBody(req, 1.5e6)); } catch (e) { return send(res, 400, { error: "bad body" }); }
      const name = LANGS[body.lang], img = body.image;
      if (!name || typeof img !== "string" || img.length < 100 || img.length > 1.2e6 || !/^[A-Za-z0-9+/=]+$/.test(img))
        return send(res, 400, { error: "bad input" });

      const ac = new AbortController();
      res.on("close", () => ac.abort());
      const prompt = promptFor(name);
      let up;
      if (PROVIDER === "gemini") {
        up = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(MODEL) + ":streamGenerateContent?alt=sse", {
          method: "POST", signal: ac.signal,
          headers: { "content-type": "application/json", "x-goog-api-key": KEY },
          body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: img } }, { text: prompt }] }],
            generationConfig: { maxOutputTokens: 300, temperature: 0 } })
        });
      } else if (PROVIDER === "openai") {
        up = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST", signal: ac.signal,
          headers: { "content-type": "application/json", authorization: "Bearer " + KEY },
          body: JSON.stringify({ model: MODEL, stream: true, max_completion_tokens: 200,
            messages: [{ role: "user", content: [{ type: "text", text: prompt },
              { type: "image_url", image_url: { url: "data:image/jpeg;base64," + img } }] }] })
        });
      } else {
        up = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST", signal: ac.signal,
          headers: { "content-type": "application/json", "x-api-key": KEY, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({ model: MODEL, max_tokens: 200, stream: true,
            messages: [{ role: "user", content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: img } },
              { type: "text", text: prompt }] }] })
        });
      }
      if (up.status === 429) return send(res, 429, { error: "rate" });
      if (!up.ok) {
        let detail = ""; try { detail = (await up.text()).slice(0, 300); } catch (_) {}
        console.error("upstream status", up.status, detail);
        return send(res, 502, { error: "upstream", provider: PROVIDER, status: up.status, detail });
      }
      res.writeHead(200, { ...CORS, "content-type": "text/event-stream", "cache-control": "no-cache", "x-accel-buffering": "no" });
      if (PROVIDER === "anthropic") { for await (const chunk of up.body) res.write(chunk); }
      else await pipeSSE(up, res, PROVIDER === "gemini"
        ? j => (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts || []).map(p => p.text || "").join("")
        : j => j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content);
      return res.end();
    }
    if (req.method === "GET" && req.url === "/diag") {   // เปิดในเบราว์เซอร์เพื่อเช็กว่า AI ตอบได้ไหม และช้าแค่ไหน
      const out = { provider: PROVIDER, model: MODEL, hasKey: !!KEY };
      if (!KEY) return send(res, 200, { ...out, error: "ยังไม่ได้ตั้งคีย์ใน Environment" });
      try {
        const t0 = Date.now(); let r;
        if (PROVIDER === "gemini")
          r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(MODEL) + ":generateContent", { method: "POST",
            headers: { "content-type": "application/json", "x-goog-api-key": KEY }, body: JSON.stringify({ contents: [{ parts: [{ text: "Reply with the word ok" }] }] }) });
        else if (PROVIDER === "openai")
          r = await fetch("https://api.openai.com/v1/chat/completions", { method: "POST",
            headers: { "content-type": "application/json", authorization: "Bearer " + KEY }, body: JSON.stringify({ model: MODEL, max_completion_tokens: 10, messages: [{ role: "user", content: "Reply with the word ok" }] }) });
        else
          r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST",
            headers: { "content-type": "application/json", "x-api-key": KEY, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model: MODEL, max_tokens: 10, messages: [{ role: "user", content: "Reply with the word ok" }] }) });
        out.status = r.status; out.ms = Date.now() - t0; out.detail = (await r.text()).slice(0, 400);
      } catch (e) { out.error = String(e && e.message || e); }
      return send(res, 200, out);
    }
    res.writeHead(404); res.end("not found");
  } catch (e) {
    if (!res.headersSent) res.writeHead(500);
    if (!res.writableEnded) res.end();
  }
}).listen(PORT, () => console.log("พร้อมใช้งานที่พอร์ต " + PORT + " | AI: " + PROVIDER + " / " + MODEL + (KEY ? "" : " (ยังไม่ได้ตั้งคีย์!)")));
