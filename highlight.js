// Small dependency-free syntax highlighter.
// window.Highlight.langFor(fileName) -> language id or null
// window.Highlight.render(text, langId) -> DocumentFragment of text nodes and <span class="t-...">
(() =>
{
  'use strict';

  const words = (s) => new Set(s.split(/\s+/).filter(Boolean));
  const BLOCK_C = [['/*', '*/']];

  const C_KW = words(`auto break case char const continue default do double else enum extern float for goto if inline int
    long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while
    bool class namespace template typename public private protected virtual override new delete this try catch throw
    using operator friend constexpr explicit mutable static_cast dynamic_cast reinterpret_cast const_cast
    uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t size_t INT8U INT16U INT32U INT8S INT16S INT32S`);

  const JS_KW = words(`async await break case catch class const continue debugger default delete do else export extends
    finally for from function get if import in instanceof let new of return set static super switch this throw try typeof
    var void while with yield interface type enum implements declare readonly public private protected abstract as
    namespace keyof string number boolean any unknown never`);

  const GENERIC_KW = words(`abstract as async await break case catch chan class const continue crate default defer do dyn
    else enum explicit extends extern final finally fn for foreach func function go goto if impl implements import in
    instanceof interface internal is let lock loop map match mod move mut namespace new operator out override package
    private protected pub public range readonly ref return select self sealed static struct super switch synchronized
    this throw throws trait try type typeof unsafe use using var virtual void volatile where while yield
    bool boolean byte char double float int long short string uint i8 i16 i32 i64 u8 u16 u32 u64 f32 f64 usize isize
    echo elseif endif endforeach endwhile require include global print`);

  const PY_KW = words(`and as assert async await break class continue def del elif else except finally for from global if
    import in is lambda nonlocal not or pass raise return try while with yield match case self`);

  const VERILOG_KW = words(`always always_comb always_ff always_latch and assign automatic begin buf case casex casez
    default defparam disable edge else end endcase endfunction endgenerate endinterface endmodule endpackage
    endprimitive endspecify endtable endtask enum event for forever fork function generate genvar if import initial
    inout input integer interface join localparam logic modport module nand negedge nor not or output package
    parameter posedge primitive real realtime reg repeat return signed specify struct supply0 supply1 table task
    time tri typedef union unique unsigned wait while wire xnor xor bit byte int shortint longint const static
    void assert property sequence class extends new virtual program endprogram endclass final priority`);

  const VHDL_KW = words(`abs access after alias all and architecture array assert attribute begin block body buffer bus
    case component configuration constant disconnect downto else elsif end entity exit file for function generate
    generic group guarded if impure in inertial inout is label library linkage literal loop map mod nand new next
    nor not null of on open or others out package port postponed procedure process pure range record register
    reject rem report return rol ror select severity signal shared sla sll sra srl subtype then to transport type
    unaffected units until use variable wait when while with xnor xor std_logic std_logic_vector integer natural
    positive boolean bit bit_vector unsigned signed rising_edge falling_edge`);

  const TCL_KW = words(`proc set unset if else elseif then for foreach while switch return break continue expr puts
    source package require namespace eval global variable upvar uplevel list lappend lindex llength lrange lsort
    string regexp regsub incr append array dict catch error exit file open close gets read after info format
    create_clock create_generated_clock set_property get_ports get_pins get_cells get_nets get_clocks
    set_input_delay set_output_delay set_false_path set_max_delay set_min_delay set_multicycle_path
    set_clock_groups set_location_assignment set_instance_assignment set_global_assignment derive_pll_clocks
    derive_clock_uncertainty`);

  const SHELL_KW = words(`if then else elif fi for while until do done case esac in function select return exit break
    continue export local readonly declare unset shift source alias echo cd set eval exec trap test`);

  const PS_KW = words(`if else elseif switch foreach for while do until break continue return function param begin
    process end try catch finally throw trap filter in exit class enum using`);

  const SQL_KW = words(`select from where insert into values update set delete create alter drop table index view
    database schema primary key foreign references constraint unique not null default and or in is like between
    exists join inner left right full outer cross on group by order having limit offset union all distinct as
    case when then else end begin commit rollback transaction if int integer bigint smallint varchar char text
    boolean date timestamp numeric decimal float real with returning asc desc`);

  const LITERALS = words('true false null nil none undefined NULL nullptr True False None NaN Infinity');
  const CONF_LITERALS = words('true false yes no on off null none');

  const LANGS = {
    c: { name: 'C / C++', line: ['//'], block: BLOCK_C, strings: ['"', "'"], kw: C_KW, consts: LITERALS, metaRe: /#[ \t]*[a-z]+/y, metaAtStart: true },
    js: { name: 'JavaScript', line: ['//'], block: BLOCK_C, strings: ['"', "'", '`'], multi: ['`'], kw: JS_KW, consts: LITERALS },
    generic: { name: 'Code', line: ['//'], block: BLOCK_C, strings: ['"', "'", '`'], multi: ['`'], kw: GENERIC_KW, consts: LITERALS },
    rust: { name: 'Rust', line: ['//'], block: BLOCK_C, strings: ['"'], kw: GENERIC_KW, consts: LITERALS },
    python: { name: 'Python', line: ['#'], strings: ['"', "'"], triple: true, kw: PY_KW, consts: LITERALS, metaRe: /@[\w.]+/y, metaAtStart: true },
    ruby: { name: 'Ruby', line: ['#'], strings: ['"', "'"], kw: words('def end class module if elsif else unless while until for in do return yield begin rescue ensure then case when require self super and or not'), consts: LITERALS },
    verilog: {
      name: 'Verilog', line: ['//'], block: BLOCK_C, strings: ['"'], kw: VERILOG_KW,
      number: /(?:\d[\d_]*)?'[sS]?[bBoOdDhH][\da-fA-FxXzZ_?]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?/y,
      numberStart: /[\d']/, idStart: /[A-Za-z_$]/, metaRe: /`\w+/y,
    },
    vhdl: { name: 'VHDL', line: ['--'], strings: ['"'], kw: VHDL_KW, ci: true },
    tcl: { name: 'Tcl', line: ['#'], strings: ['"'], kw: TCL_KW, vars: true },
    shell: { name: 'Shell', line: ['#'], strings: ['"', "'"], kw: SHELL_KW, vars: true },
    powershell: { name: 'PowerShell', line: ['#'], block: [['<#', '#>']], strings: ['"', "'"], kw: PS_KW, vars: true, ci: true },
    bat: { name: 'Batch', line: ['::'], strings: ['"'], kw: words('echo set if else for in do goto call exit rem pause cd start not exist defined setlocal endlocal'), ci: true, fn: false },
    make: { name: 'Makefile', line: ['#'], strings: [], kw: words('ifeq ifneq ifdef ifndef else endif include define endef export override'), vars: true, fn: false },
    sql: { name: 'SQL', line: ['--'], block: BLOCK_C, strings: ["'", '"'], kw: SQL_KW, ci: true },
    json: { name: 'JSON', strings: ['"'], consts: LITERALS, keys: 'json', fn: false },
    conf: { name: 'Config', line: ['#', ';'], strings: ['"', "'"], consts: CONF_LITERALS, keys: true, ci: true, fn: false },
    css: { name: 'CSS', block: BLOCK_C, strings: ['"', "'"], keys: true, metaRe: /@[\w-]+/y },
    markup: { name: 'Markup' },
    markdown: { name: 'Markdown' },
  };

  const EXT = {
    c: 'c', h: 'c', cpp: 'c', hpp: 'c', cc: 'c', cxx: 'c', ino: 'c',
    js: 'js', mjs: 'js', cjs: 'js', ts: 'js', jsx: 'js', tsx: 'js',
    java: 'generic', cs: 'generic', go: 'generic', php: 'generic', kt: 'generic', swift: 'generic', dart: 'generic', scala: 'generic',
    rs: 'rust', py: 'python', rb: 'ruby',
    v: 'verilog', sv: 'verilog', vh: 'verilog', svh: 'verilog',
    vhd: 'vhdl', vhdl: 'vhdl',
    tcl: 'tcl', xdc: 'tcl', sdc: 'tcl', qsf: 'tcl', qpf: 'tcl',
    sh: 'shell', bash: 'shell', zsh: 'shell',
    ps1: 'powershell', psm1: 'powershell', bat: 'bat', cmd: 'bat',
    mk: 'make', sql: 'sql', json: 'json',
    yml: 'conf', yaml: 'conf', toml: 'conf', ini: 'conf', cfg: 'conf', conf: 'conf', env: 'conf', properties: 'conf',
    css: 'css', scss: 'css', less: 'css',
    html: 'markup', htm: 'markup', xml: 'markup', svg: 'markup', qsys: 'markup', sopcinfo: 'markup',
    md: 'markdown', markdown: 'markdown',
  };
  const NAMES = { makefile: 'make', dockerfile: 'shell', '.gitignore': 'conf', '.gitattributes': 'conf', '.editorconfig': 'conf' };

  function langFor(fileName)
  {
    const lower = fileName.toLowerCase();
    if (NAMES[lower]) return NAMES[lower];
    const dot = lower.lastIndexOf('.');
    return dot > 0 ? (EXT[lower.slice(dot + 1)] || null) : null;
  }

  const DEFAULT_NUMBER = /0[xX][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?[a-zA-Z%]*/y;
  const VAR_RE = /\$(?:\{[^}\n]*\}|\([^)\n]*\)|[\w:]+)/y;
  const KEY_RE = /[\w.\-/]+(?=[ \t]*[:=])/y;
  const SECTION_RE = /\[[^\]\n]+\]/y;
  const JSON_COLON = /\s*:/y;

  function matchAt(re, text, i)
  {
    re.lastIndex = i;
    const m = re.exec(text);
    return m ? m[0] : null;
  }

  // Tokenizer shared by all programming and configuration languages.
  function scanCode(text, L, out)
  {
    const n = text.length;
    const idRe = /[A-Za-z_$][\w$]*/y;
    const idStart = L.idStart || /[A-Za-z_]/;
    const numRe = L.number || DEFAULT_NUMBER;
    const numStart = L.numberStart || /\d/;
    let i = 0;
    let plain = 0;
    let lineStart = true;

    const emit = (type, end) =>
    {
      if (i > plain) out(null, text.slice(plain, i));
      out(type, text.slice(i, end));
      i = end;
      plain = end;
    };

    scan:
    while (i < n)
    {
      const ch = text[i];
      if (ch === '\n') { lineStart = true; i++; continue; }
      if (ch === ' ' || ch === '\t' || ch === '\r') { i++; continue; }
      const atStart = lineStart;
      lineStart = false;

      for (const [open, close] of L.block || [])
      {
        if (text.startsWith(open, i))
        {
          const e = text.indexOf(close, i + open.length);
          emit('com', e < 0 ? n : e + close.length);
          continue scan;
        }
      }
      for (const open of L.line || [])
      {
        if (!text.startsWith(open, i)) continue;
        // "#" starts a comment only after whitespace, ";" only at the start of a line.
        if (open === '#' && i > 0 && !/\s/.test(text[i - 1])) continue;
        if (open === ';' && !atStart) continue;
        const e = text.indexOf('\n', i);
        emit('com', e < 0 ? n : e);
        continue scan;
      }

      if (L.strings && L.strings.includes(ch))
      {
        let e;
        const triple = ch + ch + ch;
        if (L.triple && text.startsWith(triple, i))
        {
          e = text.indexOf(triple, i + 3);
          e = e < 0 ? n : e + 3;
        }
        else
        {
          const multi = L.multi && L.multi.includes(ch);
          e = i + 1;
          while (e < n)
          {
            const c = text[e];
            if (c === '\\') { e += 2; continue; }
            if (c === ch) { e++; break; }
            if (c === '\n' && !multi) break;
            e++;
          }
          if (e > n) e = n;
        }
        emit(L.keys === 'json' && matchAt(JSON_COLON, text, e) !== null ? 'prop' : 'str', e);
        continue;
      }

      if (L.metaRe && (atStart || !L.metaAtStart))
      {
        const m = matchAt(L.metaRe, text, i);
        if (m) { emit('meta', i + m.length); continue; }
      }
      if (L.vars && ch === '$')
      {
        const m = matchAt(VAR_RE, text, i);
        if (m) { emit('var', i + m.length); continue; }
      }
      if (L.keys === true && atStart)
      {
        if (ch === '-' && /\s/.test(text[i + 1] || '')) { lineStart = true; i++; continue; } // YAML list item
        const section = ch === '[' ? matchAt(SECTION_RE, text, i) : null;
        if (section) { emit('meta', i + section.length); continue; }
        const key = matchAt(KEY_RE, text, i);
        if (key) { emit('prop', i + key.length); continue; }
      }
      if (numStart.test(ch))
      {
        const m = matchAt(numRe, text, i);
        if (m) { emit('num', i + m.length); continue; }
      }
      if (idStart.test(ch))
      {
        const word = matchAt(idRe, text, i);
        if (word)
        {
          const e = i + word.length;
          const key = L.ci ? word.toLowerCase() : word;
          if (L.kw && L.kw.has(key)) emit('kw', e);
          else if (L.consts && L.consts.has(key)) emit('num', e);
          else
          {
            let j = e;
            while (text[j] === ' ') j++;
            if (L.fn !== false && text[j] === '(') emit('fn', e);
            else i = e;
          }
          continue;
        }
      }
      i++;
    }
    if (n > plain) out(null, text.slice(plain));
  }

  // HTML / XML: comments, tag names, attribute names and attribute values.
  function scanMarkup(text, out)
  {
    const n = text.length;
    const tagRe = /<\/?[\w:!?.-]+/y;
    const attrRe = /[\w:@.-]+(?=\s*=)/y;
    let i = 0;
    let plain = 0;
    const emit = (type, end) =>
    {
      if (i > plain) out(null, text.slice(plain, i));
      out(type, text.slice(i, end));
      i = end;
      plain = end;
    };
    while (i < n)
    {
      if (text[i] !== '<') { i++; continue; }
      if (text.startsWith('<!--', i))
      {
        const e = text.indexOf('-->', i + 4);
        emit('com', e < 0 ? n : e + 3);
        continue;
      }
      const tag = matchAt(tagRe, text, i);
      if (!tag) { i++; continue; }
      emit('kw', i + tag.length);
      while (i < n)
      {
        const c = text[i];
        if (c === '>') { emit('kw', i + 1); break; }
        if (c === '"' || c === "'")
        {
          const e = text.indexOf(c, i + 1);
          emit('str', e < 0 ? n : e + 1);
          continue;
        }
        const attr = matchAt(attrRe, text, i);
        if (attr) { emit('prop', i + attr.length); continue; }
        i++;
      }
    }
    if (n > plain) out(null, text.slice(plain));
  }

  // Markdown: headings, fenced code, quotes, list markers and inline code.
  function scanMarkdown(text, out)
  {
    const lines = text.split('\n');
    let fenced = false;
    lines.forEach((line, idx) =>
    {
      const nl = idx < lines.length - 1 ? '\n' : '';
      if (/^\s*(```|~~~)/.test(line))
      {
        fenced = !fenced;
        out('meta', line + nl);
        return;
      }
      if (fenced) return out('str', line + nl);
      if (/^#{1,6}\s/.test(line)) return out('kw', line + nl);
      if (/^\s*>/.test(line)) return out('com', line + nl);
      let rest = line;
      const marker = /^\s*(?:[-*+]|\d+\.)\s/.exec(line);
      if (marker)
      {
        out('meta', marker[0]);
        rest = line.slice(marker[0].length);
      }
      rest.split(/(`[^`\n]+`)/).forEach((part, k) => { if (part) out(k % 2 ? 'str' : null, part); });
      if (nl) out(null, nl);
    });
  }

  function render(text, langId)
  {
    const frag = document.createDocumentFragment();
    let pending = '';
    const out = (type, chunk) =>
    {
      if (!type) { pending += chunk; return; }
      if (pending) { frag.append(pending); pending = ''; }
      const span = document.createElement('span');
      span.className = 't-' + type;
      span.textContent = chunk;
      frag.append(span);
    };
    const L = LANGS[langId];
    if (!L) pending = text;
    else if (langId === 'markup') scanMarkup(text, out);
    else if (langId === 'markdown') scanMarkdown(text, out);
    else scanCode(text, L, out);
    if (pending) frag.append(pending);
    return frag;
  }

  window.Highlight = { langFor, render, nameOf: (id) => (LANGS[id] ? LANGS[id].name : 'Text') };
})();
