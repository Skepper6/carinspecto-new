// Renders the Terms / Privacy text. Plain paragraphs still work; "## " lines become headings and "- " lines become bullet lists.
export default function LegalText({ text }) {
  const blocks = (text || '').trim().split(/\n{2,}/);
  const out = [];
  let key = 0;
  const flushList = (items) => items.length && out.push(<ul key={key++}>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>);
  for (const block of blocks) {
    let list = [];
    let para = [];
    const flushPara = () => { if (para.length) { out.push(<p key={key++}>{para.join('\n')}</p>); para = []; } };
    for (const line of block.split('\n')) {
      if (/^## /.test(line)) { flushPara(); flushList(list); list = []; out.push(<h2 key={key++}>{line.slice(3)}</h2>); }
      else if (/^- /.test(line)) { flushPara(); list.push(line.slice(2)); }
      else { flushList(list); list = []; para.push(line); }
    }
    flushPara(); flushList(list);
  }
  return <>{out}</>;
}
