import type { Campus, Room, Sitting } from './types';

export type Point = [number, number];
export type MapEdge = [string, string, number, string | null];
export type Layer = 'status' | 'seats' | 'access' | 'difference';
export type RoomState = 'open' | 'assigned' | 'closed' | 'standby';

// Display coordinates only. Travel times and accessibility still come from the run.
const plots:Record<string,[number,number,number]> = {
  AT:[-11,-5.65,6.3], AN:[-3.45,-6.3,3.55], MR:[5.2,-6.6,5.85],
  CD:[-11.7,3.8,3.25], GR:[-.75,6.15,3], BY:[10.65,.15,3.7], VX:[10,7.3,2.8],
  SA:[20.65,-5.2,4.12], OL:[21.1,1.72,3.36], PH:[20.7,8,3.3],
};
export function plotRoom(room:Room):Room {
  const [x,z,height]=plots[room.id]??[room.x,room.z,room.height];
  return {...room,x,z,height};
}
export const points: Record<string,Point> = {
  gate:[-5.25,10.32], west:[-6.5,-.3], east:[4.68,-.3], south:[16.15,-.3],
};

// The graph ends at building entrances. Intermediate bends keep footpaths out of walls.
const bends:Record<string,Point[]>={
  'gate/west':[[-5.25,6.9],[-6.5,4.6]],'gate/east':[[-2.6,9.28],[2.84,9.28],[4.68,6.25]],
  'west/CD':[[-6.5,4.6],[-8.15,6.17],[-11.7,6.17]],'west/GR':[[-6.5,4.6],[-5.25,6.9],[-3.35,8.44],[-.75,8.44]],
  'east/GR':[[4.68,6.25],[2.65,8.44],[-.75,8.44]],'east/BY':[[7,2.66],[10.65,2.66]],
  'east/VX':[[4.68,6.25],[7.21,9.54],[10,9.54]], 'gate/south':[[-2.6,9.28],[2.84,9.28],[4.68,6.25],[7.14,4.1],[12.8,4.1],[16.15,1.88]],
  'south/OL':[[16.15,1.88],[18,4.1],[21.1,4.1]],'south/PH':[[16.15,7.38],[18.65,10.18],[20.7,10.18]]
};
export function walkway(site:Record<string,Point>,path:string[]):Point[] {
  if(!path.length || path.some(id=>!site[id]))return [];
  return [site[path[0]],...path.slice(1).flatMap((to,index)=>{
    const from=path[index];
    const vias=bends[from+'/'+to]??[...(bends[to+'/'+from]??[])].reverse();
    return [...vias,site[to]];
  })];
}

export const stateColor: Record<RoomState, string> = {
  open: '#79a7ca', assigned: '#60edc6', closed: '#ff8b72', standby: '#f2c776',
};

export const stateName: Record<RoomState, string> = {
  open: 'Available', assigned: 'Assigned', closed: 'Unavailable', standby: 'Later slot',
};

export function roomState(room: Room, campus: Campus | undefined, plan: Sitting[], queued: string[]): RoomState {
  if ((campus?.closed ?? queued).includes(room.id)) return 'closed';
  const sitting = plan.find(row => row.room === room.id);
  if (campus) {
    const restored = campus.equipmentReady?.[room.id];
    const blocked = !campus.rooms[room.id];
    const offline = campus.equipmentDown.includes(room.id);
    if (blocked || offline) {
      if (sitting && (!blocked || (sitting.start > 600 && campus.laterRoutes?.[room.id]))
        && (!offline || (restored !== undefined && sitting.start >= restored))) return 'assigned';
      if ((!blocked || campus.laterRoutes?.[room.id]) && (!offline || restored !== undefined)) return 'standby';
      return 'closed';
    }
  }
  return sitting ? 'assigned' : 'open';
}

export function campusPoints(rooms: Room[]): Record<string, Point> {
  return { ...points, ...Object.fromEntries(rooms.map(room =>
    [room.id, [room.x, room.z + room.depth / 2 + .57] as Point])) };
}

export function seatsByRoom(plan: Sitting[]) {
  const count: Record<string, number> = {};
  for (const row of plan) count[row.room] = (count[row.room] ?? 0) + row.students;
  return count;
}

export function getRoute(campus: Campus | undefined, room: string, start: number) {
  const primary = campus?.rooms[room];
  return start > 600 && campus?.laterRoutes ? campus.laterRoutes[room] : primary;
}

export function planRoutes(campus: Campus | undefined, plan: Sitting[]) {
  return plan.map(row => getRoute(campus, row.room, row.start)?.path ?? []).filter(path => path.length > 1);
}

export function expandedCampus(rooms: Room[]) {
  return rooms.some(room => room.zone === 'South campus');
}
