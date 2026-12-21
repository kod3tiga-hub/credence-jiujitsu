import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { getAllNavPermissions } from "@/lib/adminNavConfig";
import { cn } from "@/lib/utils";
import { FORM_LABEL_CLS } from "@/lib/formStyles";

interface Props {
  selected: string[];
  onChange: (selected: string[]) => void;
}

/**
 * Checkbox that supports the `indeterminate` visual state.
 * React doesn't expose `indeterminate` as a JSX prop - it's a DOM-only
 * property, so it must be set imperatively via a ref.
 */
function GroupCheckbox({
  checked,
  indeterminate,
  onChange,
  className,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      className={className}
    />
  );
}

export default function AccessPermissionChecklist({ selected, onChange }: Props) {
  const permissions = getAllNavPermissions();
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());

  // Group permissions by group label
  const grouped = permissions.reduce((acc, perm) => {
    if (!acc[perm.group]) acc[perm.group] = [];
    acc[perm.group].push(perm);
    return acc;
  }, {} as Record<string, typeof permissions>);

  const toggleGroup = (group: string) => {
    const newOpen = new Set(openGroups);
    if (newOpen.has(group)) {
      newOpen.delete(group);
    } else {
      newOpen.add(group);
    }
    setOpenGroups(newOpen);
  };

  const togglePath = (path: string) => {
    const newSelected = selected.includes(path)
      ? selected.filter(p => p !== path)
      : [...selected, path];
    onChange(newSelected);
  };

  const toggleGroupAll = (group: string, allPaths: string[], checked: boolean) => {
    const newSelected = new Set(selected);
    if (checked) {
      allPaths.forEach(p => newSelected.delete(p));
    } else {
      allPaths.forEach(p => newSelected.add(p));
    }
    onChange(Array.from(newSelected));
  };

  const getGroupPaths = (group: string) => grouped[group]?.map(p => p.path) || [];
  const getGroupChecked = (group: string) => {
    const paths = getGroupPaths(group);
    return paths.length > 0 && paths.every(p => selected.includes(p));
  };
  const getGroupIndeterminate = (group: string) => {
    const paths = getGroupPaths(group);
    const checkedCount = paths.filter(p => selected.includes(p)).length;
    return checkedCount > 0 && checkedCount < paths.length;
  };

  return (
    <div data-help="access-checklist" className="space-y-3">
      <p className={FORM_LABEL_CLS}>
        Select the pages this account can open:
      </p>

      <div className="grid grid-cols-1 gap-3">
        {Object.entries(grouped).map(([group, perms]) => {
          const isOpen = openGroups.has(group);
          const paths = perms.map(p => p.path);
          const isChecked = getGroupChecked(group);
          const isIndeterminate = getGroupIndeterminate(group);

          return (
            <div key={group} className="space-y-2">
            {/* Group header */}
            <div data-help="access-perm-group" className="flex items-center gap-3 rounded-lg bg-muted/40 p-3">
              <GroupCheckbox
                checked={isChecked}
                indeterminate={isIndeterminate}
                onChange={() => toggleGroupAll(group, paths, isChecked)}
                className={cn(
                  "h-4 w-4 rounded border-2 border-accent cursor-pointer transition-colors accent-accent",
                  isChecked || isIndeterminate ? "bg-accent" : "bg-background"
                )}
              />
              <button
                // Inside the Create Admin form: type="button", or opening a group submits the
                // form and could create the account by accident.
                type="button"
                data-help="access-perm-group-name"
                onClick={() => toggleGroup(group)}
                className="flex flex-1 items-center gap-2 text-sm font-semibold text-foreground hover:text-accent transition-colors"
              >
                <ChevronDown
                  className="h-4 w-4 transition-transform"
                  style={{ transform: isOpen ? "rotate(0deg)" : "rotate(-90deg)" }}
                />
                {group}
              </button>
              <span className="text-xs text-muted-foreground">
                {paths.filter(p => selected.includes(p)).length}/{paths.length}
              </span>
            </div>

            {/* Group items */}
            {isOpen && (
              <div className="ml-4 space-y-2 border-l border-border pl-4">
                {perms.map(perm => (
                  <label
                    key={perm.path}
                    data-help="access-perm-page"
                    className="flex items-center gap-3 rounded px-2 py-1.5 hover:bg-muted/40 cursor-pointer transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(perm.path)}
                      onChange={() => togglePath(perm.path)}
                      className="h-4 w-4 rounded border border-border cursor-pointer accent-accent"
                    />
                    <div className="flex-1">
                      <p className="text-sm font-medium text-foreground">{perm.label}</p>
                      {perm.parentLabel && (
                        <p className="text-xs text-muted-foreground">{perm.parentLabel}</p>
                      )}
                    </div>
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}
      </div>

      {selected.length === 0 && (
        <div className="rounded-lg border border-dashed border-border bg-muted/20 p-4 text-center">
          <p className="text-xs text-muted-foreground">Select at least one page</p>
        </div>
      )}
    </div>
  );
}
