export type MessageFormatNode = { tag: string; text?: string; children?: MessageFormatNode[]; bold?: boolean; italic?: boolean; strike?: boolean; start?: number; mono?: boolean };
const blocks = new Set(["div", "p", "ul", "ol", "blockquote", "pre"]);
function childrenText(nodes: MessageFormatNode[]): string {
  let result = "";
  for (const node of nodes) { const part = nodeText(node); if (blocks.has(node.tag) && result && !result.endsWith("\n")) result += "\n"; result += part; }
  return result;
}
const plainText = (nodes: MessageFormatNode[]): string => nodes.map(node => node.tag === "text" ? node.text || "" : node.tag === "br" ? "\n" : plainText(node.children || [])).join("");
function nodeText(node: MessageFormatNode): string {
  if (node.tag === "text") return (node.text || "").replace(/\u00a0/g, " ");
  if (["script", "style", "img", "iframe", "object"].includes(node.tag)) return "";
  if (node.tag === "br") return "\n";
  const body = childrenText(node.children || []);
  if (node.tag === "ul" || node.tag === "ol") return (node.children || []).filter(child => child.tag === "li").map((child, index) => (node.tag === "ul" ? "- " : String((node.start || 1) + index) + ". ") + childrenText(child.children || []).replace(/\n+$/, "")).join("\n") + "\n";
  if (node.tag === "blockquote") return body.replace(/\n+$/, "").split("\n").map(line => "> " + line).join("\n") + "\n";
  if (node.tag === "pre") return String.fromCharCode(96).repeat(3) + plainText(node.children || []) + String.fromCharCode(96).repeat(3) + "\n";
  let inline = body;
  const wrap = (marker: string) => { inline = inline.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, leading, text, trailing) => leading + (text ? marker + text + marker : "") + trailing); };
  if (node.tag === "code") wrap(String.fromCharCode(96).repeat(node.mono ? 3 : 1));
  if (node.tag === "b" || node.tag === "strong" || node.bold) wrap("*");
  if (node.tag === "i" || node.tag === "em" || node.italic) wrap("_");
  if (["s", "strike", "del"].includes(node.tag) || node.strike) wrap("~");
  return blocks.has(node.tag) ? inline.endsWith("\n") ? inline : inline + "\n" : inline;
}
export function serializeMessageFormat(nodes: MessageFormatNode[]) { return childrenText(nodes).replace(/\n$/, ""); }
const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
function inlineHtml(text: string, depth = 0): string {
  if (depth > 8) return escapeHtml(text);
  let html = "";
  for (let index = 0; index < text.length;) {
    const triple = String.fromCharCode(96).repeat(3);
    if (text.startsWith(triple, index)) { const end = text.indexOf(triple, index + 3); if (end >= 0) { html += '<code data-wa-mono="true">' + escapeHtml(text.slice(index + 3, end)) + "</code>"; index = end + 3; } else { html += triple; index += 3; } continue; }
    const marker = text[index], tag = marker === "*" ? "strong" : marker === "_" ? "em" : marker === "~" ? "s" : marker.charCodeAt(0) === 96 ? "code" : null;
    const end = tag ? text.indexOf(marker, index + 1) : -1;
    if (tag && end > index + 1 && !/\s/.test(text[index + 1]) && !/\s/.test(text[end - 1])) { const inner = text.slice(index + 1, end); html += "<" + tag + ">" + (tag === "code" ? escapeHtml(inner) : inlineHtml(inner, depth + 1)) + "</" + tag + ">"; index = end + 1; }
    else { html += escapeHtml(marker); index++; }
  }
  return html;
}
export function messageFormatHtml(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n"); let html = "";
  for (let index = 0; index < lines.length;) {
    const triple = String.fromCharCode(96).repeat(3);
    if (lines[index] === triple) { const end = lines.indexOf(triple, index + 1); if (end >= 0) { html += "<pre>" + escapeHtml("\n" + lines.slice(index + 1, end).join("\n") + (end > index + 1 ? "\n" : "")) + "</pre>"; index = end + 1; continue; } }
    const bullet = /^[-*] (.*)$/.exec(lines[index]), numbered = /^(\d+)\. (.*)$/.exec(lines[index]);
    if (bullet || numbered) { const ordered = Boolean(numbered); html += ordered ? '<ol start="' + Number(numbered![1]) + '">' : "<ul>"; while (index < lines.length) { const row = (ordered ? /^(\d+)\. (.*)$/ : /^[-*] (.*)$/).exec(lines[index]); if (!row) break; html += "<li>" + inlineHtml(row[ordered ? 2 : 1]) + "</li>"; index++; } html += ordered ? "</ol>" : "</ul>"; }
    else if (lines[index].startsWith("> ")) { html += "<blockquote>" + inlineHtml(lines[index].slice(2)) + "</blockquote>"; index++; }
    else { html += "<div>" + (lines[index] ? inlineHtml(lines[index]) : "<br>") + "</div>"; index++; }
  }
  return html;
}
