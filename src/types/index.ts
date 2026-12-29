export * from './time';
export * from './entity';
export * from './campaign';
export * from './project';

export type AppMode = 'home' | 'viewer' | 'editor';

export type SelectionTarget =
  | { kind: 'entity'; id: string }
  | { kind: 'territory'; id: string }
  | { kind: 'battle'; id: string }
  | { kind: 'tacticalPath'; id: string }
  | { kind: 'eventPin'; id: string }
  | { kind: 'camera'; id: string };
