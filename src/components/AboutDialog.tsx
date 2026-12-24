import React from 'react';
import { DialogWindow } from './DialogWindow.tsx';
import { useFormDialogKeys } from '../core/dialogStack.ts';
import { APP_INFO, APP_LIBRARIES } from '../core/AppInfo.ts';
import { btnPrimary } from './formBits.tsx';

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex gap-3 py-0.5">
    <div className="w-28 shrink-0 text-[color:var(--h-999999,#999999)]">{label}</div>
    <div className="min-w-0 break-words select-text">{children}</div>
  </div>
);

const Link: React.FC<{ href: string; children?: React.ReactNode }> = ({ href, children }) => (
  <a href={href} target="_blank" rel="noreferrer" className="text-[color:var(--h-007acc,#007acc)] hover:underline">
    {children ?? href}
  </a>
);

/** Okno „Informacje o programie”: wersja, autor, kontakt, zgłaszanie błędów, licencje. */
export const AboutDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  useFormDialogKeys('about-dialog', onClose, onClose);
  const i = APP_INFO;
  const issues = i.bugsByEmail ? '' : i.issues || (i.github ? `${i.github.replace(/\/$/, '')}/issues` : '');
  return (
    <DialogWindow title={`O programie ${i.name}`} width={440} modal testId="about-dialog" onClose={onClose} autoFocus="[data-default]">
      <div className="px-5 pt-4 pb-3 text-[13px] text-[color:var(--h-dddddd,#dddddd)]">
        <div className="flex items-center gap-3 mb-3">
          <img src={`${import.meta.env.BASE_URL}figuraIcon64.png`} alt="" width={48} height={48} draggable={false} />
          <div>
            <div className="text-[16px] font-semibold">{i.name}</div>
            <div className="text-[12px] text-[color:var(--h-999999,#999999)]">Wersja {i.version} · © {i.year}</div>
          </div>
        </div>
        <div className="mb-2">{i.description}</div>
        {i.author && <Row label="Autor">{i.author}</Row>}
        {i.email && <Row label="E-mail"><Link href={`mailto:${i.email}`}>{i.email}</Link></Row>}
        {i.github && <Row label="Strona projektu"><Link href={i.github} /></Row>}
        {i.bugsByEmail && i.email && <Row label="Zgłaszanie błędów">e-mailem: <Link href={`mailto:${i.email}?subject=${encodeURIComponent(i.name + ' ' + i.version + ': błąd')}`}>{i.email}</Link></Row>}
        {issues && <Row label="Zgłaszanie błędów"><Link href={issues} /></Row>}
        {i.license && <Row label="Licencja">{i.license}</Row>}
        <div className="mt-3 mb-1 text-[color:var(--h-999999,#999999)]">Wykorzystane biblioteki i narzędzia</div>
        <div className="max-h-52 overflow-auto rounded border border-[color:var(--h-333333,#333333)] divide-y divide-[color:var(--h-2b2b2b,#2b2b2b)] text-[12px]" data-testid="about-libs">
          {APP_LIBRARIES.map((l) => (
            <div key={l.name} className="flex justify-between gap-3 px-2 py-1">
              <span><b>{l.name}</b> <span className="text-[color:var(--h-999999,#999999)]">· {l.use}</span></span>
              <span className="shrink-0 text-[color:var(--h-999999,#999999)]">{l.license}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-end px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" data-default onClick={onClose} className={btnPrimary} data-testid="about-close">Zamknij</button>
      </div>
    </DialogWindow>
  );
};
