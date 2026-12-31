import { useState, useEffect, useRef } from 'react';
import { Check, Copy, ChevronDown, X } from 'lucide-react';
import { useWorkspace } from '../context/DataModeContext.jsx';

export const labels = {
  passed: 'Passed first try',
  flaky: 'Flaky',
  consistently_failing: 'Consistent failure',
  not_reproduced: 'Not reproduced',
  error: 'Error',
  received: 'Queued',
  running: 'Running',
};
export const colors = {
  passed: 'blue',
  flaky: 'amber',
  consistently_failing: 'red',
  not_reproduced: 'green',
  error: 'red',
  Active: 'green',
  Connected: 'green',
  Fixed: 'green',
  Validated: 'green',
  Accepted: 'green',
  Rejected: 'red',
  'Needs Human Review': 'amber',
  'Needs Review': 'amber',
  Open: 'amber',
};

export function Badge({ status }) {
  return (
    <span className={`badge ${colors[status] || 'blue'}`}>
      <i />
      {labels[status] || status}
    </span>
  );
}

export function Select({ icon: Icon, label, value, onChange, options }) {
  return (
    <label className="select control">
      {Icon && <Icon size={15} />}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <ChevronDown size={14} />
    </label>
  );
}

export function CopyButton({ text, children = 'Copy', iconLabel }) {
  const [copied, setCopied] = useState(false);
  const { notify } = useWorkspace();
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      notify('Clipboard access failed. Select the text to copy it manually.');
    }
  }
  return (
    <button className="control" onClick={copy} title={iconLabel}
      aria-label={iconLabel && (copied ? 'Copied' : iconLabel)}>
      {copied ? <Check /> : <Copy />}
      {!iconLabel && (copied ? 'Copied' : children)}
    </button>
  );
}

export function Dialog({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialog-body">
        <div className="row">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}

export const dateTime = (value) =>
  new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
export function ago(value) {
  if (!value) return 'No builds';
  const min = Math.floor((Date.now() - Date.parse(value)) / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return min + 'm ago';
  if (min < 1440) return Math.floor(min / 60) + 'h ago';
  return Math.floor(min / 1440) + 'd ago';
}

export function Avatar({ user }) {
  const name = user?.name || user?.username || 'Guest';
  return user?.avatarUrl ? (
    <img className="avatar" alt="" src={user.avatarUrl} />
  ) : (
    <span className="avatar">
      {name
        .split(' ')
        .map((part) => part[0])
        .slice(0, 2)
        .join('')}
    </span>
  );
}
