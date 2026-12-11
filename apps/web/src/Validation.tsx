import {
  findEventProblems,
  findLinkProblems,
  findOutdoorProblems,
  type Project,
} from '@crystal-map-studio/core';
import { useMemo } from 'react';

import { allMaps, eventLimits } from './mapEdits';

const SEVERITY_LABELS = { error: 'Error', warning: 'Warning' } as const;

export function Validation({ project }: { readonly project: Project | undefined }) {
  const links = useMemo(() => {
    if (!project) return [];
    const maps = allMaps(project);
    return [
      ...findLinkProblems(maps),
      ...findEventProblems(maps, eventLimits(project)),
      ...findOutdoorProblems(project).map((message) => ({
        severity: 'error' as const,
        message,
      })),
    ];
  }, [project]);
  if (!project) return <p>Open a project to check it for problems.</p>;
  if (project.diagnostics.length === 0 && links.length === 0) {
    return <p>No problems found in the maps and tilesets.</p>;
  }
  return (
    <ul className="diagnostics">
      {project.diagnostics.map(({ severity, message, path, line }, index) => (
        <li key={index}>
          <span className={`severity-${severity}`}>{SEVERITY_LABELS[severity]}</span>
          <span>{message}</span>
          <code>{line === undefined ? path : `${path}:${line}`}</code>
        </li>
      ))}
      {links.map(({ message, severity }) => (
        <li key={message}>
          <span className={`severity-${severity}`}>{SEVERITY_LABELS[severity]}</span>
          <span>{message}</span>
        </li>
      ))}
    </ul>
  );
}
