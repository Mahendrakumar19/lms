'use client';

import { createElement, useEffect, useState, type ReactNode } from 'react';

const allowedTags = new Set(['p', 'div', 'br', 'strong', 'b', 'em', 'i', 'u', 'h2', 'h3', 'ol', 'ul', 'li', 'blockquote', 'a', 'img']);
const discardedTags = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template']);

function safeUrl(value: string | null) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
  } catch {}
}

function renderNode(node: Node, key: number): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (!(node instanceof HTMLElement)) return null;
  const tag = node.tagName.toLowerCase();
  if (discardedTags.has(tag)) return null;
  const children = Array.from(node.childNodes).map(renderNode);
  if (!allowedTags.has(tag)) return createElement('span', { key }, children);
  if (tag === 'a') return createElement('a', { key, href: safeUrl(node.getAttribute('href')), className: 'underline' }, children);
  if (tag === 'img') {
    const src = safeUrl(node.getAttribute('src'));
    return src ? createElement('img', { key, src, alt: node.getAttribute('alt') || '', loading: 'lazy' }) : null;
  }
  if (tag === 'br') return createElement('br', { key });
  return createElement(tag, { key }, children);
}

export default function WebsiteArticleBody({ content, format }: { content: string; format?: 'text' | 'html' }) {
  const [html, setHtml] = useState<ReactNode>(null);
  useEffect(() => {
    if (format !== 'html') return;
    const template = document.createElement('template');
    template.innerHTML = content;
    setHtml(Array.from(template.content.childNodes).map(renderNode));
  }, [content, format]);

  return format === 'html'
    ? <div className="space-y-3 break-words [&_ol]:list-decimal [&_ul]:list-disc [&_li]:ml-5">{html}</div>
    : <p className="whitespace-pre-wrap break-words">{content}</p>;
}
