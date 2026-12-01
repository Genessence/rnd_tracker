// Upload the MOM of an ended meeting (plain-text format in domain/mom-upload.ts). It becomes the draft MOM to review and publish.
import { Download, FileUp } from 'lucide-react';
import { useRef, useState } from 'react';
import { button, SimulatedTag } from '../../design';
import { MOM_TEMPLATE, SAMPLE_MOM } from '../../domain/mom-upload';
import type { Meeting } from '../../domain/types';
import { uploadMom, useDenied } from '../../sim/teams';

const download = (name: string, text: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
};

export function UploadMom({ m }: { m: Meeting }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const denied = useDenied('scheduleMeeting');
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button type="button" disabled={!!denied} title={denied} onClick={() => fileRef.current?.click()} className={button('secondary', undefined, 'md')}><FileUp size={14} aria-hidden /> Upload MOM file</button>
        <button type="button" disabled={!!denied} title={denied} className={button('secondary', undefined, 'md')} onClick={() => setErrors(uploadMom(m.id, SAMPLE_MOM, 'MHI-2028-DV-review-MOM.txt'))}>Use sample MOM</button>
        <SimulatedTag label="Simulated upload" />
      </div>
      <input ref={fileRef} type="file" accept=".txt,.md,text/plain" className="hidden" aria-label="MOM file"
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) setErrors(uploadMom(m.id, await f.text(), f.name)); e.target.value = ''; }} />
      <div className="flex gap-1">
        <button type="button" className={button('ghost')} onClick={() => download('MOM-template.txt', MOM_TEMPLATE)}><Download size={14} aria-hidden /> Template</button>
        <button type="button" className={button('ghost')} onClick={() => download('MOM-sample.txt', SAMPLE_MOM)}><Download size={14} aria-hidden /> Sample</button>
      </div>
      {errors.length > 0 && <p role="alert" className="text-table text-danger">{errors.join(' ')}</p>}
    </div>
  );
}
