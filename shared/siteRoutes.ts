export const siteRoutes = { home: '/', founders: '/founders', login: '/login', planner: '/app' } as const;

export function calendarReturn(value: unknown): 'connected' | 'permission_failed' | undefined {
  return value === 'connected' || value === 'permission_failed' ? value : undefined;
}

export function plannerEntry(path: typeof siteRoutes.login | typeof siteRoutes.planner, search: string, expired = false) {
  const calendar = calendarReturn(new URLSearchParams(search).get('calendar'));
  const params = new URLSearchParams();
  if (calendar) params.set('calendar', calendar);
  if (expired) params.set('expired', '1');
  return params.size ? path + '?' + params.toString() : path;
}
