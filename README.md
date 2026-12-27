# ZooLink MCP Template — قالب موصل ZooLink لـ Zool-AI

> Zero-dependency MCP (Model Context Protocol) connector template compatible with **Zool-AI**.
> قالب موصل MCP بلا أي تبعيات، متوافق مع **Zool-AI**، جاهز للنسخ والتعديل.

Node.js >= 18 فقط. لا `npm install`. لا أسرار في المستودع.

---

## العربية

### ما هذا؟
قالب بسيط لبناء موصلات ZooLink: خادم MCP يتكلم JSON-RPC 2.0 عبر **stdio** (محلي) أو **HTTP** (`POST /mcp`)، مع وصف/بيان (`zoolink.json` و `/.well-known/zoolink.json`)، مصادقة Bearer، وأذونات بنطاقات (scopes) لكل أداة.

### التشغيل
```bash
node src/server.mjs                 # stdio (لأدوات MCP المحلية)
node src/server.mjs --http 8787     # HTTP: POST /mcp ، GET /health
node src/server.mjs --manifest      # طباعة بيان الموصل
npm test                            # اختبار دخان فعلي: stdio + HTTP mock
```

### المصادقة والأذونات
| المتغير | المعنى | الافتراضي |
|---|---|---|
| `ZOOLINK_TOKEN` | رمز Bearer لطلبات HTTP. إلزامي في الإنتاج، يُحفظ في مخزن أسرار الاستضافة فقط | غير مضبوط = بلا مصادقة (تطوير محلي فقط) |
| `ZOOLINK_SCOPES` | النطاقات الممنوحة، مفصولة بفواصل: `read` و/أو `write` | `read` |
| `PORT` | منفذ HTTP | `8787` |

كل أداة تعلن نطاقها المطلوب (`scope`). استدعاء أداة `write` بلا منح النطاق يُرفض برسالة واضحة ولا يُنفَّذ.

### الأدوات المثال
| الأداة | النطاق | الوصف |
|---|---|---|
| `echo` | read | يعيد الرسالة كما هي |
| `get_time` | read | الوقت الحالي (افتراضياً Africa/Khartoum) |
| `calculator` | read | جمع/طرح/ضرب/قسمة آمنة بلا `eval` |
| `search_notes` | read | بحث في ملاحظات مثال (mock) |
| `create_note` | write | إنشاء ملاحظة مثال في الذاكرة فقط |

إضافة إلى مورد `zoolink://about` وقالب مطالبة `summarize_notes`، ودعم `initialize` و `ping` و `tools/list` و `resources/*` و `prompts/*`.

### كيف تبني موصلك؟
1. انسخ المستودع وغيّر `SERVER_INFO` والبيان في `zoolink.json`.
2. استبدل أدوات المثال في مصفوفة `TOOLS` داخل `src/server.mjs` بأدوات خدمتك: الاسم، الوصف (عربي/إنجليزي)، `inputSchema`، النطاق، ودالة `run`.
3. اجعل الافتراضي قراءة فقط؛ امنح `write` فقط عند الحاجة الحقيقية.
4. ضع `ZOOLINK_TOKEN` طويلاً عشوائياً في بيئة الاستضافة، ولا ترفعه إلى Git أبداً.
5. شغّل `npm test` ووسّعه باختبارات أدواتك، ثم سجّل عنوان `/mcp` في Zool-AI/ZooLink.

### الأمان
- لا أسرار في الكود أو الملفات؛ `.env.example` أمثلة فقط.
- مقارنة الرمز بزمن ثابت (`timingSafeEqual`)، وحد لحجم جسم الطلب.
- الحاسبة بلا `eval`؛ المدخلات تُتحقق منها قبل التنفيذ.

---

## English

### What is this?
A minimal template for building ZooLink connectors: an MCP server speaking JSON-RPC 2.0 over **stdio** (local) or **HTTP** (`POST /mcp`), with a connector manifest (`zoolink.json`, served at `/.well-known/zoolink.json`), Bearer authentication, and per-tool scope permissions.

### Run
```bash
node src/server.mjs                 # stdio (local MCP clients)
node src/server.mjs --http 8787     # HTTP: POST /mcp, GET /health
node src/server.mjs --manifest      # print the connector manifest
npm test                            # real smoke test: stdio + HTTP mock
```

### Auth & permissions
| Env var | Meaning | Default |
|---|---|---|
| `ZOOLINK_TOKEN` | Bearer token for HTTP. Required in production; keep it only in your host's secret store | unset = unauthenticated (local dev only) |
| `ZOOLINK_SCOPES` | Granted scopes, comma-separated: `read` and/or `write` | `read` |
| `PORT` | HTTP port | `8787` |

Each tool declares its required `scope`. Calling a `write` tool without the grant is refused with a clear error and never executed.

### Example tools
`echo`, `get_time` (default Africa/Khartoum), `calculator` (safe, no `eval`), `search_notes` (mock), `create_note` (write, in-memory mock) — plus resource `zoolink://about`, prompt `summarize_notes`, and `initialize` / `ping` / `tools/list` / `resources/*` / `prompts/*`.

### Build your own connector
1. Copy this repo; change `SERVER_INFO` and `zoolink.json`.
2. Replace the example entries in the `TOOLS` array in `src/server.mjs` with your service's tools (name, bilingual description, `inputSchema`, scope, `run` function).
3. Default to read-only; grant `write` only when truly needed.
4. Set a long random `ZOOLINK_TOKEN` in your host environment; never commit it.
5. Run `npm test`, extend it for your tools, then register the `/mcp` URL in Zool-AI/ZooLink.

### Security
- No secrets in code or files; `.env.example` holds placeholders only.
- Constant-time token comparison, request-body size cap, input validation, no `eval`.

## Files / الملفات
- `src/server.mjs` — the whole server / الخادم كاملاً
- `test/smoke.mjs` — stdio + HTTP smoke tests / اختبارات
- `zoolink.json` — connector manifest / بيان الموصل
- `llms.txt`, `docs/LLMS.md` — guidance for AI agents / إرشاد لوكلاء الذكاء الاصطناعي
- `.env.example` — environment placeholders / أمثلة متغيرات

MIT License. Part of the Zool-AI / ZooLink ecosystem by Muzammil Yahya (KG).
