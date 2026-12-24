import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ProjectFileEntry } from '../types';

export function FilesView() {
  const [files, setFiles] = useState<ProjectFileEntry[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('README.md');
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    fetch('/api/files')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        const list: ProjectFileEntry[] = data.files ?? [];
        setFiles(list);
        if (list.length > 0 && !list.some((f) => f.path === selectedPath)) {
          setSelectedPath(list[0].path);
        }
      })
      .catch(() => {
        if (active) setError('Could not load project file list.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedPath) return;
    let active = true;
    setLoading(true);
    setError('');
    fetch(`/api/file?path=${encodeURIComponent(selectedPath)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to read file.');
        return data;
      })
      .then((data) => {
        if (active) setContent(data.content ?? '');
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load file.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPath]);

  const groups = ['Python Package', 'Unit Tests', 'Docs & Metadata'];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = selectedPath.split('/').pop() || 'file.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight text-[#0F172A]">Source &amp; Documentation</h2>
          <p className="text-sm text-[#475569]">
            Complete zero-dependency <code className="text-[#0F172A]">agent-crashtest/</code> repository ready to inspect or download.
          </p>
        </div>
        <a
          href="/api/download-zip"
          download="agent-crashtest.zip"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          Download agent-crashtest.zip
        </a>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        <div className="bg-white border border-[#E2E6ED] rounded-lg p-3 space-y-4">
          {groups.map((groupName) => {
            const items = files.filter((f) => f.group === groupName);
            if (items.length === 0) return null;
            return (
              <div key={groupName} className="space-y-1">
                <div className="px-2 py-1 text-xs font-medium text-[#475569]">{groupName}</div>
                {items.map((entry) => {
                  const active = entry.path === selectedPath;
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      onClick={() => setSelectedPath(entry.path)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left text-xs font-mono transition-colors ${
                        active
                          ? 'bg-[#EFF6FF] text-[#1D4ED8] font-medium'
                          : 'text-[#0F172A] hover:bg-[#F6F7F9]'
                      }`}
                    >
                      <span className="truncate flex items-center gap-1.5">
                        <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-70" />
                        {entry.path}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="lg:col-span-3 bg-white border border-[#E2E6ED] rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#E2E6ED] bg-[#FAFBFC]">
            <span className="font-mono text-xs font-medium text-[#0F172A]">{selectedPath}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                disabled={!content}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E6ED] rounded-md hover:bg-[#F6F7F9] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                disabled={!content}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E6ED] rounded-md hover:bg-[#F6F7F9] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
            </div>
          </div>

          {error ? (
            <div className="p-6 text-sm text-[#B91C1C]">{error}</div>
          ) : loading ? (
            <div className="p-6 text-sm text-[#475569]">Loading file...</div>
          ) : (
            <pre className="p-4 text-xs font-mono text-[#0F172A] leading-relaxed overflow-x-auto max-h-[640px] whitespace-pre">
              {content}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
