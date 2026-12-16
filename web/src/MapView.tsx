import { lazy, Suspense, type ComponentProps } from 'react';
import type { CampusMap as CampusMapComponent } from './CampusMap';

const CampusMap = lazy(async () => {
  const { CampusMap: component } = await import('./CampusMap');
  return { default: component };
});

export function MapView(props: ComponentProps<typeof CampusMapComponent>) {
  return <Suspense fallback={<div className="campus-stage map-loading" role="status">
    <span className="spinner" /> Loading campus map…
  </div>}>
    <CampusMap {...props} />
  </Suspense>;
}
