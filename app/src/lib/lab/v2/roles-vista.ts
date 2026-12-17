import type { Rol } from '../three-step';

export type ViewRole = Rol | 'contratista' | 'mandante';

export const VIEW_ROLES = ['operador', 'instructor', 'jefatura', 'contratista', 'mandante'] as const satisfies readonly ViewRole[];

export function viewRoleFromUrl(value: string | null): ViewRole | null {
  return VIEW_ROLES.find(role => role === value) ?? null;
}

export function signingRole(role: ViewRole | null): Rol | null {
  return role === 'contratista' || role === 'mandante' ? null : role;
}
