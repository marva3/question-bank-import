const wordNamespaces = [
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main',
];

const mathNamespaces=[
  'http://schemas.openxmlformats.org/officeDocument/2006/math',
  'http://purl.oclc.org/ooxml/officeDocument/math',
];

function wordText(paragraph,namespace){
  function read(node){
    const kind=node.localName;
    const children=()=>Array.from(node.children,read).join('');
    if(mathNamespaces.includes(node.namespaceURI)){
      const part=name=>Array.from(node.children).find(child=>child.localName===name&&child.namespaceURI===node.namespaceURI);
      const value=name=>part(name)?read(part(name)):'';
      if(kind==='t')return node.textContent;
      if(kind==='f')return '[frac]'+value('num')+'|'+value('den')+'[/frac]';
      if(kind==='sSup'||kind==='sSub'){
        const style=kind==='sSup'?'sup':'sub';
        return value('e')+'['+style+']'+value(style)+'[/'+style+']';
      }
      return children();
    }
    if(node.namespaceURI===namespace){
      if(['del','moveFrom','pPr','rPr'].includes(kind))return '';
      if(kind==='t')return node.textContent;
      if(kind==='br'||kind==='cr')return '\n';
      if(kind==='tab')return '\t';
      if(kind==='r'){
        const text=children();
        const props=Array.from(node.children).find(child=>child.namespaceURI===namespace&&child.localName==='rPr');
        const align=props?.getElementsByTagNameNS(namespace,'vertAlign')[0]?.getAttributeNS(namespace,'val');
        if(align==='superscript'||align==='subscript'){
          const tag=align==='superscript'?'sup':'sub';
          return '['+tag+']'+text+'[/'+tag+']';
        }
        return text;
      }
    }
    return children();
  }
  return read(paragraph);
}

const drawingNamespace = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const relationshipNamespace = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const imageTypes = {png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', gif:'image/gif'};
const MAX_IMAGES = 40, MAX_IMAGE_BYTES = 6 * 1024 * 1024;

function cellText(cell, namespace) {
  return Array.from(cell.getElementsByTagNameNS(namespace, 'p'),
    paragraph => wordText(paragraph, namespace).replace(/\s+/g, ' ').trim())
    .filter(Boolean).join(' ').replace(/\|/g, '¦');
}

// A Word table becomes aligned lines "| a | b |"; the importer wraps them in a monospace block.
function tableLines(table, namespace) {
  const rows = Array.from(table.children).filter(node => node.namespaceURI === namespace && node.localName === 'tr')
    .map(row => Array.from(row.children).filter(node => node.namespaceURI === namespace && node.localName === 'tc')
      .map(cell => cellText(cell, namespace)));
  const columns = Math.max(0, ...rows.map(row => row.length));
  const widths = Array.from({length: columns}, (_, index) => Math.max(1, ...rows.map(row => (row[index] ?? '').length)));
  return rows.filter(row => row.some(Boolean)).map(row =>
    '| ' + widths.map((width, index) => (row[index] ?? '').padEnd(width)).join(' | ') + ' |');
}

function wordSource(entries, namespace) {
  const relations = new Map();
  const rels = entries['word/_rels/document.xml.rels'];
  if (rels) {
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(rels), 'application/xml');
    for (const relation of Array.from(doc.getElementsByTagName('Relationship'))) {
      const target = relation.getAttribute('Target') ?? '';
      if (/\/image$/.test(relation.getAttribute('Type') ?? '') && !/^[a-z]+:/i.test(target))
        relations.set(relation.getAttribute('Id'), 'word/' + target.replace(/^\/?(word\/)?/, ''));
    }
  }
  return relations;
}

// Reads text, tables and embedded pictures. Pictures stay out of the text: each one becomes a
// line "[img:N]" and its bytes are returned in `images` so the page can upload them.
export async function readDocxContent(file) {
  const {unzipSync} = await import('https://cdn.jsdelivr.net/npm/fflate@0.8.3/esm/browser.js');
  let body, namespace, entries = {};
  try {
    const entry = 'word/document.xml';
    entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: item => (item.name === entry && item.originalSize <= 4 * 1024 * 1024) ||
        item.name === 'word/_rels/document.xml.rels' ||
        (/^word\/media\/[^/]+\.(png|jpe?g|webp|gif)$/i.test(item.name) && item.originalSize <= MAX_IMAGE_BYTES),
    });
    const xml = new TextDecoder().decode(entries[entry]);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    namespace = doc.documentElement.namespaceURI;
    if (wordNamespaces.includes(namespace) && doc.documentElement.localName === 'document') {
      body = doc.getElementsByTagNameNS(namespace, 'body')[0];
    }
  } catch {
    // Corrupt or unsupported Word files use the same localized error.
  }
  if (!body) throw new Error('Не удалось прочитать Word. Проверьте, что это файл .docx.');
  const relations = wordSource(entries, namespace);
  const images = [], imageIndex = new Map();
  const imageLines = paragraph => {
    const lines = [];
    for (const blip of Array.from(paragraph.getElementsByTagNameNS(drawingNamespace, 'blip'))) {
      const path = relations.get(blip.getAttributeNS(relationshipNamespace, 'embed'));
      const bytes = path && entries[path];
      if (!bytes) continue;
      if (!imageIndex.has(path)) {
        if (images.length >= MAX_IMAGES) throw new Error('В файле больше 40 картинок.');
        const extension = path.split('.').at(-1).toLowerCase();
        images.push({bytes, mime: imageTypes[extension], name: path.split('/').at(-1)});
        imageIndex.set(path, images.length);
      }
      lines.push('[img:' + imageIndex.get(path) + ']');
    }
    return lines;
  };
  const lines = [];
  const walk = node => {
    for (const child of Array.from(node.children)) {
      if (child.namespaceURI === namespace && child.localName === 'p') {
        const text = wordText(child, namespace);
        if (text.trim()) lines.push(text);
        lines.push(...imageLines(child));
      } else if (child.namespaceURI === namespace && child.localName === 'tbl') {
        lines.push(...tableLines(child, namespace));
      } else walk(child);
    }
  };
  walk(body);
  const text = lines.join('\n').trim();
  if (!text) throw new Error('В документе Word нет текста.');
  return {text, images};
}

export async function readDocx(file) {
  return (await readDocxContent(file)).text;
}

const xmlEscape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Builds a minimal .docx (one paragraph per line) from plain lines of text.
export function buildDocx(lines, zipSync) {
  const encode = text => new TextEncoder().encode(text);
  const paragraphs = lines.map(line => line
    ? '<w:p><w:r><w:t xml:space="preserve">' + xmlEscape(line) + '</w:t></w:r></w:p>'
    : '<w:p/>').join('');
  return zipSync({
    '[Content_Types].xml': encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + paragraphs + '</w:body></w:document>'),
  });
}
