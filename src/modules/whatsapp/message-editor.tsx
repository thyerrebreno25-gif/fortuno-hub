"use client";
import { memo, useId, useLayoutEffect, useRef, useState } from "react";
import { ActionIcon, Group, Menu, Stack, Text, Tooltip } from "@mantine/core";
import { IconArrowRight, IconBold, IconItalic, IconStrikethrough, IconList, IconListNumbers, IconQuote, IconClearFormatting, IconArrowBackUp, IconArrowForwardUp } from "@tabler/icons-react";
import { messageFormatHtml, serializeMessageFormat, type MessageFormatNode } from "./message-format";
import styles from "./message-editor.module.css";
function formatNode(node: Node): MessageFormatNode {
  if (node.nodeType === 3) return { tag: "text", text: node.textContent || "" };
  if (!(node instanceof HTMLElement)) return { tag: "text", text: "" };
  return { tag: node.tagName.toLowerCase(), mono: node.dataset.waMono === "true", children: Array.from(node.childNodes).map(formatNode),
    bold: Number(node.style.fontWeight) >= 600 || node.style.fontWeight === "bold", italic: node.style.fontStyle === "italic", strike: node.style.textDecoration.includes("line-through"), start: node instanceof HTMLOListElement ? node.start : undefined };
}
export const WhatsAppFormattedText = memo(function WhatsAppFormattedText({ text }: { text: string }) {
  return <div className={styles.formatted} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 14 }} dangerouslySetInnerHTML={{ __html: messageFormatHtml(text) }}/>;
});
export function WhatsAppMessageEditor({ value, onChange, label, disabled = false, maxLength = 5000 }: {
  value: string; onChange: (value: string) => void; label: string; disabled?: boolean; maxLength?: number;
}) {
  const id = useId(), editor = useRef<HTMLDivElement>(null), range = useRef<Range | null>(null), emitted = useRef<string | null>(null);
  const [error, setError] = useState("");
  useLayoutEffect(() => { if (editor.current && value !== emitted.current) { editor.current.innerHTML = value ? messageFormatHtml(value) : ""; emitted.current = value; range.current = null; } }, [value]);
  function remember() { const selection = window.getSelection(); if (selection?.rangeCount && editor.current?.contains(selection.anchorNode)) range.current = selection.getRangeAt(0).cloneRange(); }
  function focus() {
    if (!editor.current) return;
    editor.current.focus(); const selection = window.getSelection();
    if (range.current && editor.current.contains(range.current.commonAncestorContainer)) { selection?.removeAllRanges(); selection?.addRange(range.current); }
  }
  function emit() {
    if (!editor.current) return;
    const text = serializeMessageFormat(Array.from(editor.current.childNodes).map(formatNode));
    if (text.length > maxLength) { editor.current.innerHTML = value ? messageFormatHtml(value) : ""; range.current = null; setError("A mensagem ultrapassa o limite de " + maxLength.toLocaleString("pt-BR") + " caracteres."); return; }
    setError(""); emitted.current = text; onChange(text); remember();
  }
  function command(name: string, argument?: string) { if (disabled) return; focus(); document.execCommand(name, false, argument); emit(); }
  const controls = [
    ["Negrito", "bold", IconBold], ["Itálico", "italic", IconItalic], ["Tachado", "strikeThrough", IconStrikethrough],
    ["Lista com marcadores", "insertUnorderedList", IconList], ["Lista numerada", "insertOrderedList", IconListNumbers],
    ["Citação", "formatBlock", IconQuote], ["Limpar formatação", "removeFormat", IconClearFormatting],
    ["Desfazer", "undo", IconArrowBackUp], ["Refazer", "redo", IconArrowForwardUp],
  ] as const;
  return <Stack gap={5}>
    <Text component="label" htmlFor={id} size="sm" fw={500}>{label}</Text>
    <div className={styles.root}>
      <Group className={styles.toolbar} gap={3} role="toolbar" aria-label="Formatação da mensagem">
        {controls.map(([title, action, Icon]) => <Tooltip label={title} key={action}><ActionIcon variant="subtle" color="gray" aria-label={title} disabled={disabled} onMouseDown={event => event.preventDefault()} onClick={() => command(action, action === "formatBlock" ? "blockquote" : undefined)}><Icon size={17}/></ActionIcon></Tooltip>)}
        <Menu withinPortal><Menu.Target><ActionIcon title="Inserir seta" variant="subtle" color="gray" aria-label="Inserir seta" disabled={disabled} onMouseDown={event => { event.preventDefault(); remember(); }}><IconArrowRight size={17}/></ActionIcon></Menu.Target><Menu.Dropdown>{["→", "➜", "⇒", "↳", "↓", "✓"].map(symbol => <Menu.Item key={symbol} onClick={() => command("insertText", symbol + " ")}>{symbol}</Menu.Item>)}</Menu.Dropdown></Menu>
      </Group>
      <div id={id} ref={editor} role="textbox" aria-label={label} aria-multiline="true" aria-disabled={disabled} aria-describedby={id + "-help"} contentEditable={!disabled} suppressContentEditableWarning className={styles.editor + " " + styles.formatted} data-placeholder="Escreva sua mensagem…" onInput={emit} onMouseUp={remember} onKeyUp={remember} onBlur={remember}
        onPaste={event => { event.preventDefault(); const text = event.clipboardData.getData("text/plain"); if (text.length + value.length - (window.getSelection()?.toString().length || 0) > maxLength) { setError("O texto colado ultrapassa o limite da mensagem."); return; } command("insertText", text); }}
        onDrop={event => event.preventDefault()}
        onKeyDown={event => { if (!(event.ctrlKey || event.metaKey)) return; const key = event.key.toLowerCase(); if (["b", "i", "u"].includes(key)) { event.preventDefault(); if (key === "u") setError("O WhatsApp não oferece sublinhado em mensagens de texto."); else command(key === "b" ? "bold" : "italic"); } }}/>
    </div>
    <Group id={id + "-help"} justify="space-between" gap="xs"><Text size="xs" c={error ? "orange" : "dimmed"}>{error || "Formatação compatível com o WhatsApp"}</Text><Text size="xs" c="dimmed">{value.length.toLocaleString("pt-BR")} / {maxLength.toLocaleString("pt-BR")}</Text></Group>
  </Stack>;
}
