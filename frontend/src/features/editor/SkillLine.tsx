import { skillLine } from './content'

/** A line of skills with its group name in bold: "Frontend: React, Redux". */
export function SkillLine({ line, boldClassName = 'font-bold' }: { line: string; boldClassName?: string }) {
  if (!skillLine(line).label) return line
  const end = line.indexOf(':') + 1
  return (
    <>
      <span className={boldClassName}>{line.slice(0, end)}</span>
      {line.slice(end)}
    </>
  )
}
