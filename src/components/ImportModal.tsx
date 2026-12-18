import React, { useState } from 'react';
import { X } from 'lucide-react';
import { parseGraphDlcUrl, type ParsedGraphDlcUrl } from '../core/mapCodec';

interface ImportModalProps {
  onClose: () => void;
  onApplyUrl: (parsed: ParsedGraphDlcUrl) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({ onClose, onApplyUrl }) => {
  const [urlText, setUrlText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleImportUrl = () => {
    setError(null);
    try {
      const parsed = parseGraphDlcUrl(urlText);
      onApplyUrl(parsed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось разобрать URL');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Импорт GraphDLC URL</span>
          <button type="button" className="icon-tiny" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <textarea
            rows={3}
            className="modal-textarea mono"
            value={urlText}
            onChange={(e) => setUrlText(e.target.value)}
            placeholder="https://logic-arrows.io/map-main123?merge=modA:16:-4&merge=modB:32:8"
          />

          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Отмена
            </button>
            <button type="button" className="btn-primary" onClick={handleImportUrl}>
              Импортировать
            </button>
          </div>

          {error && <div className="modal-error">{error}</div>}
        </div>
      </div>
    </div>
  );
};
