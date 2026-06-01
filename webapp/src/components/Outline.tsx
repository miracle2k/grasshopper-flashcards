import { Fragment, forwardRef } from 'react';
import type { Tree } from '../types';
import { expandRows } from '../lib/tree';

type OutlineProps = {
  tree: Tree;
  compact?: boolean;
  flush?: boolean;
  style?: 'nested' | 'inline';
  pillClass?: string;
  pillProps?: (path: string, item: string, index: number) => Record<string, unknown> | undefined;
  dropTargets?: Record<string, string>; // path -> id
  onDropAt?: (path: string, item: string) => void;
  className?: string;
};

const FOLDER_ICON = (
  <svg
    className="gh-folder-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4l2 2h9A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5v-11Z" />
  </svg>
);

/**
 * Indented-outline renderer. Two visual styles supported, but the brief asks
 * for the nested style by default — pills sit on their own indented line below
 * the folder row. That matches the ideas.html default and is what the rest of
 * the app expects.
 */
const Outline = forwardRef<HTMLDivElement, OutlineProps>(function Outline(
  { tree, compact, flush, style = 'nested', pillClass, pillProps, dropTargets, className },
  ref,
) {
  const rows = expandRows(tree);
  return (
    <div
      ref={ref}
      className={
        'gh-outline' +
        (compact ? ' compact' : '') +
        (flush ? ' flush' : '') +
        (className ? ' ' + className : '')
      }
    >
      {rows.map(({ path, items, depth }) => {
        const hasItems = items && items.length > 0;
        const hasDrop = dropTargets && dropTargets[path];
        const folderRow = (
          <div
            key={path + ':folder'}
            className="gh-row gh-row-folder"
            data-path={path}
            style={{ paddingLeft: depth * 20 }}
          >
            <span className="gh-path">
              {FOLDER_ICON}
              <span>{path}</span>
            </span>
            {style === 'inline' && hasItems && (
              <span className="gh-pills">
                {items!.map((item, i) => (
                  <span
                    key={i}
                    className={'gh-pill' + (pillClass ? ' ' + pillClass : '')}
                    data-path={path}
                    data-index={i}
                    data-item={item}
                    {...(pillProps?.(path, item, i) || {})}
                  >
                    {item}
                  </span>
                ))}
              </span>
            )}
            {style === 'inline' && hasDrop && (
              <span className="gh-drop" data-drop-path={path} data-drop-id={dropTargets![path]} />
            )}
          </div>
        );

        if (style === 'inline') return folderRow;

        // nested style: items on their own indented row
        const itemsRow =
          hasItems || hasDrop ? (
            <div
              key={path + ':items'}
              className="gh-row gh-row-items"
              data-path={path}
              style={{ paddingLeft: (depth + 1) * 20 }}
            >
              {hasItems && (
                <span className="gh-pills">
                  {items!.map((item, i) => (
                    <span
                      key={i}
                      className={'gh-pill' + (pillClass ? ' ' + pillClass : '')}
                      data-path={path}
                      data-index={i}
                      data-item={item}
                      {...(pillProps?.(path, item, i) || {})}
                    >
                      {item}
                    </span>
                  ))}
                </span>
              )}
              {hasDrop && (
                <span className="gh-drop" data-drop-path={path} data-drop-id={dropTargets![path]} />
              )}
            </div>
          ) : null;

        return (
          <Fragment key={path}>
            {folderRow}
            {itemsRow}
          </Fragment>
        );
      })}
    </div>
  );
});

export default Outline;
