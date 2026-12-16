import {
  Activity, Archive, BarChart3, BookOpen, Building2, Command, FlaskConical, GraduationCap, LayoutDashboard, Network,
  Radio, Radar, Send, ShieldCheck, Siren, TramFront, UsersRound, Waypoints, Zap,
} from 'lucide-react';
import type { AgentId } from './types';

export const agents = {
  campus: { name: 'Campus', role: 'Incident environment', icon: Radio, color: 'silver', detail: 'Publishes incident state and the run clock.' },
  coordinator: { name: 'Coordinator', role: 'Exam scheduling', icon: Command, color: 'mint', detail: 'Selects recovery plans, requests observations, and coordinates revisions under a bounded reasoning strategy.' },
  facilities: { name: 'Facilities', role: 'Rooms and equipment', icon: Building2, color: 'blue', detail: 'Offers rooms against closures, capacity, reservations and available equipment.' },
  access: { name: 'Accessibility', role: 'Route viability', icon: Waypoints, color: 'violet', detail: 'Audits step-free travel against the campus graph and reports routes that fail the 12-minute policy.' },
  staffing: { name: 'Staffing', role: 'Invigilator coverage', icon: UsersRound, color: 'sand', detail: 'Verifies invigilator supply and supports allocation across simultaneous sittings.' },
  review: { name: 'Review', role: 'Validation and feedback', icon: ShieldCheck, color: 'rose', detail: 'Explains findings from the validator and requests at most one improved replacement when reflection is enabled.' },
  registry: { name: 'Registry', role: 'Academic timetable', icon: GraduationCap, color: 'violet', detail: 'Issues approved exam sections and protected start deadlines used by the validator.' },
  infrastructure: { name: 'Infrastructure', role: 'Service restoration', icon: Zap, color: 'sand', detail: 'Prioritizes one reserve uplink kit and publishes the time the recovered lab becomes usable.' },
  mobility: { name: 'Mobility', role: 'Campus transfers', icon: TramFront, color: 'blue', detail: 'Dispatches accessible reserve transport and reports when the inter-campus route returns to service.' },
  communications: { name: 'Communications', role: 'Student notifications', icon: Send, color: 'mint', detail: 'Activates alternate capacity during a portal outage and queues notices for validated schedule changes.' },
} satisfies Record<AgentId, { name: string; role: string; icon: typeof Radio; color: string; detail: string }>;

export const agentIds = (Object.keys(agents) as AgentId[]).filter(id => id !== 'campus');
export const views = [
  { id: 'overview', path: '/', label: 'Overview', icon: LayoutDashboard, section: 'Workspace' },
  { id: 'incidents', path: '/incidents', label: 'Scenarios', icon: Siren, section: 'Workspace' },
  { id: 'operations', path: '/operations', label: 'Simulation', icon: Radar, section: 'Workspace' },
  { id: 'agents', path: '/agents', label: 'Agent Network', icon: Network, section: 'Workspace' },
  { id: 'experiments', path: '/experiments', label: 'Experiment Lab', icon: FlaskConical, section: 'Research' },
  { id: 'analytics', path: '/analytics', label: 'Analytics', icon: BarChart3, section: 'Research' },
  { id: 'runs', path: '/runs', label: 'Run Archive', icon: Archive, section: 'Research' },
  { id: 'protocols', path: '/protocols', label: 'Protocol Library', icon: BookOpen, section: 'Research' },
] as const;

export type View = typeof views[number]['id'];

export function currentView(): View {
  const legacy = { '#simulate': 'operations', '#compare': 'experiments', '#history': 'runs' } as const;
  return legacy[window.location.hash as keyof typeof legacy]
    ?? views.find(view => view.path === window.location.pathname.replace(/\/$/, '') || view.path === window.location.pathname)?.id
    ?? 'overview';
}

export const incidentTheme = {
  Facilities: { icon: Building2, color: 'coral' },
  Accessibility: { icon: Waypoints, color: 'lavender' },
  Technology: { icon: Zap, color: 'aqua' },
  Equipment: { icon: Zap, color: 'aqua' },
  Mobility: { icon: TramFront, color: 'aqua' },
  Communications: { icon: Send, color: 'lavender' },
  Staffing: { icon: UsersRound, color: 'amber' },
  Capacity: { icon: Activity, color: 'coral' },
};

export function theme(category: string) {
  return incidentTheme[category as keyof typeof incidentTheme] ?? incidentTheme.Facilities;
}
