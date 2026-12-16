import type { Result, Trace } from './types';

export type Chapter = {
  label: string; title: string; explanation: string; events: Trace[]; figure?: string; figureLabel?: string;
};

function hasKind(kind: string) {
  return (event: Trace) => event.kind === kind;
}

export function hallClosureChapters(run: Result): Chapter[] {
  const [closure,lift] = run.events.filter(hasKind('broadcast'));
  const proposal = run.events.find(hasKind('proposal'));
  const revision = run.events.find(hasKind('revision'));
  const final = run.events.find(hasKind('finish'));
  if (!closure || !lift || !proposal || !revision || !final) return [];

  const before = proposal.data.assessment?.seated ?? run.beforeReview.seated;
  const hall = proposal.data.plan?.find(row => row.room === 'MR');
  const figure = run.assessment.valid ? run.assessment.seated : 0;
  const toTime = run.plan.at(0)?.start;
  const delay = toTime === undefined ? 0 : Math.max(0,toTime-600);
  const range = (after:number,before:number,keep:(event:Trace)=>boolean) =>
    run.events.filter(event=>event.seq>after&&event.seq<=before&&keep(event));
  const messages = (event:Trace)=>event.kind==='message';
  const roomOffers = range(closure.seq,proposal.seq,event=>messages(event)
    && (event.agent==='facilities'||event.to==='facilities'||event.agent==='staffing'||event.to==='staffing')).slice(0,4);
  const reviewRequest = range(lift.seq,revision.seq,event=>messages(event)&&event.agent==='review');
  const check = range(lift.seq,revision.seq,event=>messages(event)&&(event.agent==='access'||event.to==='access'));
  const revised = run.events.find(event=>event.seq>revision.seq&&event.kind==='proposal');
  const dispatch = run.events.find(hasKind('dispatch'));
  return [
    { label:'Hall closes', title:'An exam hall closes',
      explanation:`Water damage closes Atlas Hall. All nine agents receive the alert and start looking for seats for ${run.assessment.total} students.`,
      figure:`${run.assessment.total}`, figureLabel:'students affected', events:[closure] },
    { label:'First plan', title:'Agents agree on an initial plan',
      explanation:`Facilities checks rooms and Staffing checks who can supervise the exam. The first plan puts ${hall?.students} students in Meridian Centre and ${before-(hall?.students??0)} in Grove Hall.`,
      figure:`${before}`, figureLabel:'seats in the first plan', events:[...roomOffers,proposal] },
    { label:'Lift outage', title:'The lift outage changes the plan',
      explanation:'The lift at Meridian Centre stops working. Accessibility reports that students who need step-free access can no longer reach the exam room.',
      figure:'1', figureLabel:'accessibility violation found', events:[lift,...check] },
    { label:'Revision', title:'Review sends the plan back',
      explanation:'Review asks the Coordinator to try again. The new plan moves the Meridian group to Cedar Hall, where everyone can reach the room.',
      figure:`${run.beforeReview.issues.length} → ${run.assessment.issues.length}`, figureLabel:'violations after revision',
      events:[...reviewRequest,revision,...(revised ? [revised] : [])] },
    { label:'Result', title:`${figure} students receive a seat`,
      explanation:`The exam can go ahead in Cedar Hall and Grove Hall${delay ? `, ${delay} minutes later` : ''}. Communications queues a simulated notice for each affected student.`,
      figure:`${figure}/${run.assessment.total}`, figureLabel:'students seated', events:[...(dispatch ? [dispatch] : []),final] },
  ];
}

export const eventLabel: Record<string,string> = {
  start:'Run opened', finish:'Final result', message:'Direct message', broadcast:'Campus alert',
  observation:'Observation', action:'Tool action', intervention:'Support action', proposal:'Recovery proposal',
  adaptation:'Plan check', reflection:'Review', revision:'Revised plan', reasoning:'Decision',
  dispatch:'Student notices', memory:'Memory', retrieval:'Policy lookup', loop:'Reasoning check',
};
