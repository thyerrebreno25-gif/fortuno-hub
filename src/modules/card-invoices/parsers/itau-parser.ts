import type { PdfTextLine } from "../pdf-reader.client";
import type { ParsedInvoice, ParsedInvoiceItem } from "../types";
import { isItauAzulLayout, parseItauAzulInvoice } from "./itau-azul-parser";

const DATE_AT_START = /^\s*(\d{1,2})\/(\d{1,2})\b/;
const FULL_DATE = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/;
const MONEY = /-?\s*R\$\s*\d{1,3}(?:\.\d{3})*,\d{2}\b/gi;
const INSTALLMENT = /(\d{1,2})\s*\/\s*(\d{1,2})\b/;

const MONTHS: Record<string, number> = {
  janeiro: 1,
  fevereiro: 2,
  marco: 3,
  abril: 4,
  maio: 5,
  junho: 6,
  julho: 7,
  agosto: 8,
  setembro: 9,
  outubro: 10,
  novembro: 11,
  dezembro: 12,
};

type RawMovement = {
  date: string;
  description: string;
  amount: number;
  installment?: string;
  cardLastDigits?: string;
  transactionType?: ParsedInvoiceItem["transactionType"];
};

type MovementSection = "NONE" | "DOMESTIC" | "INTERNATIONAL";

function normalize(value: string): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseMoney(value: string): number | null {
  const negative = /^\s*-/.test(value) || /\(.*\)/.test(value);
  const parsed = Number(
    value
      .replace(/R\$/gi, "")
      .replace(/[()\s]/g, "")
      .replace(/\./g, "")
      .replace(",", ".")
      .replace(/[^\d.-]/g, ""),
  );

  if (!Number.isFinite(parsed)) return null;
  return negative ? -Math.abs(parsed) : parsed;
}

function toIsoDate(day: number, month: number, year: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseFullDate(value: string): string | null {
  const match = value.match(FULL_DATE);
  if (!match) return null;
  const iso = toIsoDate(Number(match[1]), Number(match[2]), Number(match[3]));
  const date = new Date(iso + "T12:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

function extractDueDate(source: PdfTextLine[]): string | null {
  for (let index = 0; index < source.length; index += 1) {
    const header = source[index];
    if (!/\bvencimento\b/i.test(normalize(header.text))) continue;
    const label = header.parts?.find(part => /^(?:com\s+)?vencimento(?:\s+em)?\s*:?\s*(?:\d{1,2}\/\d{1,2}\/\d{4})?$/i.test(normalize(part.text)));
    const nearbyLines: PdfTextLine[] = [];
    // Business previews render the due date in a separate box, interleaved with
    // payment/limit labels. Read its column, not an arbitrary adjacent date.
    for (let nearby = index; nearby <= Math.min(index + 12, source.length - 1); nearby += 1) {
      const line = source[nearby];
      if (line.page !== header.page || header.y - line.y > 80) break;
      if (nearby > index && /^(?:Resumo da fatura|Lancamentos|Saldo da fatura)\b/i.test(normalize(line.text))) break;
      nearbyLines.push(line);
    }
    if (label) {
      for (const line of nearbyLines) {
        for (const part of line.parts ?? []) {
          if (part.x < label.x - 25 || part.x > label.x + 110) continue;
          const date = parseFullDate(part.text);
          if (date) return date;
        }
      }
      // Never fall across columns when the PDF provides positioning.
      continue;
    }
    for (const line of nearbyLines) {
      const date = parseFullDate(line.text);
      if (date) return date;
    }
  }

  return null;
}

function extractClosingDate(lines: string[], dueDate: string | null): string | null {
  const dueYear = dueDate ? Number(dueDate.slice(0, 4)) : new Date().getFullYear();

  for (let index = 0; index < lines.length; index += 1) {
    if (!/data\s+de\s+fechamento\s*:/i.test(normalize(lines[index]))) continue;

    for (let nearby = index; nearby <= Math.min(index + 2, lines.length - 1); nearby += 1) {
      const fullDate = parseFullDate(lines[nearby]);
      if (fullDate && fullDate !== dueDate) return fullDate;

      const textDate = normalize(lines[nearby]).toLowerCase().match(/\b(\d{1,2})\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/);
      if (textDate) {
        const day = Number(textDate[1]), month = MONTHS[textDate[2]];
        // A January due date may refer to a December closing in the previous year.
        const year = dueDate && (month > Number(dueDate.slice(5, 7)) || month === Number(dueDate.slice(5, 7)) && day > Number(dueDate.slice(8, 10))) ? dueYear - 1 : dueYear;
        return toIsoDate(day, month, year);
      }
    }
  }

  return dueDate;
}

function extractInvoiceTotal(source: PdfTextLine[]): number | null {
  for (const line of source) {
    if (!/^\s*total\s+da\s+fatura\b/i.test(normalize(line.text))) continue;
    const values = [...line.text.matchAll(MONEY)];
    const last = values.at(-1);
    if (!last) continue;
    const amount = parseMoney(last[0]);
    if (amount !== null) return Math.abs(amount);
  }

  return null;
}

function resolveYear(day: number, month: number, closingDate: string): number {
  const closingYear = Number(closingDate.slice(0, 4));
  const closingMonth = Number(closingDate.slice(5, 7));
  const closingDay = Number(closingDate.slice(8, 10));

  return month > closingMonth || (month === closingMonth && day > closingDay)
    ? closingYear - 1
    : closingYear;
}

function extractInstallment(description: string): { description: string; value?: string } {
  const matches = [...description.matchAll(new RegExp(INSTALLMENT.source, "g"))];
  const match = matches.at(-1);
  if (!match || match.index === undefined) return { description };

  const current = Number(match[1]);
  const total = Number(match[2]);
  if (current < 1 || total < 2 || current > total) return { description };

  const cleaned = `${description.slice(0, match.index)} ${description.slice(match.index + match[0].length)}`
    .replace(/\s+/g, " ")
    .trim();

  return { description: cleaned, value: `${current}/${total}` };
}

function parseMovement(
  line: PdfTextLine,
  closingDate: string,
  cardLastDigits: string | undefined,
): RawMovement | null {
  const dateMatch = line.text.match(DATE_AT_START);
  if (!dateMatch) return null;

  const values = [...line.text.matchAll(MONEY)];
  const last = values.at(-1);
  if (!last || last.index === undefined) return null;

  const amount = parseMoney(last[0]);
  if (amount === null || amount === 0) return null;

  const rawDescription = line.text
    .slice(dateMatch[0].length, last.index)
    .replace(/\s+/g, " ")
    .trim();
  if (!rawDescription) return null;

  const installment = extractInstallment(rawDescription);
  const day = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);

  return {
    date: toIsoDate(day, month, resolveYear(day, month, closingDate)),
    description: installment.description,
    amount,
    installment: installment.value,
    cardLastDigits,
    transactionType: installment.value ? "INSTALLMENT_PURCHASE" : "PURCHASE",
  };
}

function internationalDescription(
  source: PdfTextLine[],
  index: number,
  datePartX: number,
): string {
  const line = source[index];
  const descriptionFrom = (candidate: PdfTextLine) => normalize(
    (candidate.parts ?? [])
      .filter((part) => part.x > datePartX && part.x < 290)
      .map((part) => part.text)
      .join(" "),
  );

  const inline = descriptionFrom(line);
  if (inline) return inline;

  for (const nearby of [index - 1, index + 1]) {
    const candidate = source[nearby];
    if (!candidate || candidate.page !== line.page || Math.abs(candidate.y - line.y) > 5) continue;
    const description = descriptionFrom(candidate);
    if (description && !DATE_AT_START.test(description)) return description;
  }

  return "COMPRA INTERNACIONAL";
}

function parseInternationalMovement(
  source: PdfTextLine[],
  index: number,
  closingDate: string,
  cardLastDigits: string | undefined,
): RawMovement | null {
  const line = source[index];
  const dateMatch = line.text.match(DATE_AT_START);
  if (!dateMatch) return null;

  const parts = line.parts ?? [];
  const datePart = parts.find((part) => DATE_AT_START.test(part.text));
  const amountPart = [...parts]
    .reverse()
    .find((part) => /^-?\s*R\$\s*\d{1,3}(?:\.\d{3})*,\d{2}$/i.test(part.text));
  const fallbackAmounts = [...line.text.matchAll(MONEY)];
  const fallbackAmount = fallbackAmounts.at(-1)?.[0];
  const amount = parseMoney(amountPart?.text ?? fallbackAmount ?? "");
  if (amount === null || amount === 0) return null;

  const day = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  return {
    date: toIsoDate(day, month, resolveYear(day, month, closingDate)),
    description: internationalDescription(source, index, datePart?.x ?? -1),
    amount,
    cardLastDigits,
    transactionType: "INTERNATIONAL_PURCHASE",
  };
}

function merchantKey(description: string): string {
  return normalize(description)
    .toUpperCase()
    .replace(/^(?:ESTORNO|CREDITO)(?:\s+DE)?\s+/, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sameMerchant(left: string, right: string): boolean {
  const a = merchantKey(left);
  const b = merchantKey(right);
  const shortest = Math.min(a.length, b.length);

  return shortest >= 6 && (a.startsWith(b) || b.startsWith(a));
}

function isExplicitReversal(description: string): boolean {
  return /^(?:ESTORNO|CREDITO)\b/i.test(normalize(description));
}

function reconcileCredits(movements: RawMovement[]): RawMovement[] {
  const positives = movements
    .filter((movement) => movement.amount > 0)
    .map((movement) => ({ ...movement }));
  const credits = movements.filter((movement) => movement.amount < 0);
  const remainingCredits: RawMovement[] = [];

  for (const credit of credits) {
    let candidates = positives.filter(
      (movement) => movement.amount > 0
        && movement.date === credit.date
        && sameMerchant(movement.description, credit.description),
    );

    // Estornos identificados pelo banco podem aparecer dias depois da cobrança.
    if (!candidates.length && isExplicitReversal(credit.description)) {
      candidates = positives.filter(
        (movement) => movement.amount > 0
          && sameMerchant(movement.description, credit.description),
      );
    }

    let remaining = Math.abs(credit.amount);

    if (!candidates.length) {
      remainingCredits.push({ ...credit });
      continue;
    }

    for (const candidate of candidates) {
      if (remaining <= 0.004) break;
      const applied = Math.min(candidate.amount, remaining);
      candidate.amount = Number((candidate.amount - applied).toFixed(2));
      remaining = Number((remaining - applied).toFixed(2));
    }

    if (remaining > 0.004) {
      remainingCredits.push({ ...credit, amount: -remaining });
    }
  }

  return [
    ...positives.filter((movement) => movement.amount >= 0.01),
    ...remainingCredits,
  ].sort((left, right) => left.date.localeCompare(right.date));
}

export function parseItauInvoice(source: PdfTextLine[]): ParsedInvoice {
  if (isItauAzulLayout(source)) {
    return parseItauAzulInvoice(source);
  }

  const lines = source.map((line) => line.text.replace(/\s+/g, " ").trim()).filter(Boolean);
  const warnings: string[] = [];
  const dueDate = extractDueDate(source);
  const closingDate = extractClosingDate(lines, dueDate);
  const invoiceTotal = extractInvoiceTotal(source);
  const movements: RawMovement[] = [];
  let inMovementSection = false;
  let movementSection: MovementSection = "NONE";
  let foundMovements = false;
  let currentCard: string | undefined;

  if (closingDate) {
    for (let index = 0; index < source.length; index += 1) {
      const line = source[index];
      const key = normalize(line.text);
      if (/^Lancamentos$/i.test(key)) {
        inMovementSection = true;
        // Alguns PDFs antigos iniciam as compras nacionais logo após este
        // título, sem repetir o subtítulo "Lançamentos nacionais".
        movementSection = "DOMESTIC";
        foundMovements = true;
        continue;
      }
      if (!inMovementSection) continue;

      // A fatura pode reunir vários cartões. Cada cartão encerra o próprio
      // bloco com "Total de lançamentos nacionais", mas a seção continua no
      // cartão seguinte. O fim real acontece em "Produtos, serviços e encargos".
      if (/^Produtos,? servicos e encargos\b/i.test(key)) break;
      if (/^Total de lancamentos nacionais\b/i.test(key)) {
        movementSection = "NONE";
        continue;
      }
      if (/^Total de lancamentos internacionais\b/i.test(key)) {
        movementSection = "NONE";
        continue;
      }

      const card = key.match(/\bFINAL\s+(\d{4})\b/i);
      if (card) {
        currentCard = card[1];
        continue;
      }

      if (/^Lancamentos nacionais$/i.test(key)) {
        movementSection = "DOMESTIC";
        continue;
      }
      if (/^Lancamentos internacionais$/i.test(key)) {
        movementSection = "INTERNATIONAL";
        continue;
      }

      if (movementSection === "NONE") continue;

      const movement = movementSection === "INTERNATIONAL"
        ? parseInternationalMovement(source, index, closingDate, currentCard)
        : parseMovement(line, closingDate, currentCard);
      if (movement) movements.push(movement);
    }
  }

  const reconciled = reconcileCredits(movements);
  const items: ParsedInvoiceItem[] = reconciled.map((movement, index) => ({
    id: index + 1,
    date: movement.date,
    description: movement.description,
    amount: movement.amount,
    installment: movement.installment,
    cardLastDigits: movement.cardLastDigits,
    transactionType: movement.transactionType
      ?? (movement.installment ? "INSTALLMENT_PURCHASE" : "PURCHASE"),
    exportable: true,
  }));
  const identifiedTotal = Number(items.reduce((sum, item) => sum + item.amount, 0).toFixed(2));

  if (!dueDate) {
    warnings.push("O vencimento não foi identificado no cabeçalho da fatura do Itaú. Confira o PDF selecionado.");
  }
  if (!foundMovements && !lines.some(line => /^Lancamentos$/i.test(normalize(line)))) {
    warnings.push('A seção "Lançamentos" não foi localizada no PDF do Itaú.');
  }
  if (!closingDate) {
    warnings.push("A data de fechamento não foi identificada automaticamente na fatura do Itaú.");
  }
  if (!items.length) {
    warnings.push("Nenhum lançamento exportável foi identificado no layout do Itaú.");
  }
  if (items.length && lines.some(line => /^Aberta\b/i.test(normalize(line)))) {
    warnings.push("Este PDF é uma prévia de fatura aberta. Os valores podem mudar até o fechamento; confira a fatura antes de enviar os lançamentos.");
  }
  if (invoiceTotal === null) {
    warnings.push("O valor total não foi identificado automaticamente na fatura do Itaú.");
  } else if (Math.abs(invoiceTotal - identifiedTotal) >= 0.01) {
    warnings.push(
      `A soma reconhecida foi R$ ${identifiedTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}, enquanto a fatura informa R$ ${invoiceTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`,
    );
  }

  return {
    bank: "ITAU",
    invoiceTotal,
    dueDate,
    items,
    warnings,
  };
}
