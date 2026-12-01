// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { draftMom, endMeeting, publishMom, scheduleMeeting, updateMom, uploadMom, type NewMeeting } from '../src/sim/teams';
import { SAMPLE_MOM } from '../src/domain/mom-upload';

const s = () => useStore.getState();
const MGMT = 'p-management-lead';
const mtg: NewMeeting = { title: 'DV review', projectId: 'prj-rac-01', stage: 'DV', attendeeIds: ['p-jatin-sharma', 'p-satbir-singh'], date: '2026-10-16', time: '10:00', weekly: false };
const snap = () => {
  const { meetings, moms, tasks, emails, notifications, actionLog } = s();
  return JSON.stringify({ meetings, moms, tasks, emails, notifications, actionLog });
};
const meeting = (id: string) => s().meetings.find((m) => m.id === id)!;

beforeEach(() => s().resetDemo());

describe('simulated Teams', () => {
  it('Management cannot schedule, end, draft, upload, edit or publish', () => {
    // a scheduled, an ended, and a drafted meeting set up by the head
    const scheduled = scheduleMeeting(mtg);
    const ended = scheduleMeeting(mtg);
    endMeeting(ended);
    const drafted = scheduleMeeting(mtg);
    endMeeting(drafted);
    const momId = draftMom(drafted);

    s().setPersona(MGMT);
    const before = snap();
    expect(scheduleMeeting(mtg)).toBe('');
    endMeeting(scheduled);
    expect(draftMom(ended)).toBe('');
    expect(uploadMom(ended, SAMPLE_MOM).length).toBeGreaterThan(0);
    updateMom(momId, { decisions: [] });
    expect(publishMom(momId)).toBe(false);
    expect(snap()).toBe(before);
  });

  it('a permitted persona runs the full flow on prj-rac-01: transcript, draft, publish creates tasks and the MOM email', () => {
    s().setPersona('p-satbir-singh');
    const id = scheduleMeeting(mtg);
    expect(s().emails.at(-1)).toMatchObject({ kind: 'INVITE', relatedId: id });
    endMeeting(id);
    expect(meeting(id).transcript?.length).toBeGreaterThan(0);
    const momId = draftMom(id);
    const mom = s().moms.find((m) => m.id === momId)!;
    expect(mom.actions.length).toBeGreaterThan(0);
    // the transcript names owners outside RAC; the lead assigns them to his own engineer so he may create the tasks
    updateMom(momId, { actions: mom.actions.map((a) => ({ ...a, ownerId: 'p-jatin-sharma' })), decisions: [] });
    const tasks = s().tasks.length;
    expect(publishMom(momId)).toBe(true);
    expect(s().tasks.length).toBe(tasks + mom.actions.length);
    expect(s().moms.find((m) => m.id === momId)).toMatchObject({ status: 'PUBLISHED' });
    expect(s().emails.some((e) => e.kind === 'MOM' && e.relatedId === momId)).toBe(true);
  });

  it('a meeting outside the MHI 2028 review gets no seeded transcript', () => {
    const other = scheduleMeeting({ ...mtg, projectId: s().projects.find((p) => p.id !== 'prj-rac-01')!.id });
    endMeeting(other);
    expect(meeting(other)).toMatchObject({ status: 'ENDED', transcript: undefined });
    const noProject = scheduleMeeting({ ...mtg, projectId: undefined });
    endMeeting(noProject);
    expect(meeting(noProject).transcript).toBeUndefined();
    // the manual path: an empty draft to fill by hand
    const momId = draftMom(other);
    expect(s().moms.find((m) => m.id === momId)).toMatchObject({ decisions: [], actions: [] });
  });

  it('email HTML escapes user text and never links to the real Teams domain', () => {
    const id = scheduleMeeting({ ...mtg, title: '<script>alert(1)</script>' });
    const invite = s().emails.find((e) => e.kind === 'INVITE' && e.relatedId === id)!;
    expect(invite.html).not.toContain('<script>');
    expect(invite.html).toContain('&lt;script&gt;');
    expect(invite.html).not.toMatch(/href="https?:/);
    endMeeting(id);
    const momId = draftMom(id);
    updateMom(momId, { decisions: [{ text: '<img src=x onerror=alert(1)>' }] });
    publishMom(momId);
    const mail = s().emails.find((e) => e.kind === 'MOM' && e.relatedId === momId)!;
    expect(mail.html).not.toContain('<img');
  });

  it('publish is all-or-nothing: one refused task means nothing is created, published or sent', () => {
    const id = scheduleMeeting(mtg);
    endMeeting(id);
    const momId = draftMom(id);
    s().setPersona('p-jatin-sharma'); // an engineer may not assign tasks to others
    updateMom(momId, { actions: [{ text: 'Mine', ownerId: 'p-jatin-sharma' }, { text: 'Not mine', ownerId: 'p-dhiraj-gupta' }], decisions: [] });
    const before = snap();
    expect(publishMom(momId)).toBe(false);
    expect(snap()).toBe(before);
    expect(s().moms.find((m) => m.id === momId)!.status).toBe('DRAFT');
  });
});
