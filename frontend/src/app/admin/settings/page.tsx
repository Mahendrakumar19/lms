'use client';

import { useState, useEffect } from 'react';
import {
  Container,
  Card,
  Button,
  Badge,
  Input,
  Alert,
  Modal,
  Tabs,
  Table,
  Section,
  PageHeader,
  LoadingState,
  Divider,
} from '@/components/ui/design-system';
import { adminApi } from '@/services/api';

interface Setting {
  key: string;
  value: any;
  valueType: string;
  category?: string;
  label: string;
  description: string | null;
  updatedBy?: string | null;
  updatedAt: string | null;
}

interface SettingsGrouped {
  [category: string]: Setting[];
}

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<SettingsGrouped>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<any>('');
  const [activeTab, setActiveTab] = useState<string>('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newSetting, setNewSetting] = useState({
    key: '',
    value: '',
    valueType: 'string',
    category: 'custom',
    label: '',
    description: '',
  });

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const response = await adminApi.getSettings();
      if (response?.success && response?.data) {
        setSettings(response.data);
        const cats = Object.keys(response.data).sort();
        if (cats.length > 0) {
          setActiveTab(prev => (prev && cats.includes(prev) ? prev : cats[0]));
        }
      } else {
        setError(response?.error || 'Failed to load settings');
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (key: string, value: any) => {
    setSaving(key);
    try {
      const response = await adminApi.updateSetting(key, value);
      if (response?.success) {
        setSettings(prev => {
          const newSettings = { ...prev };
          for (const cat of Object.keys(newSettings)) {
            newSettings[cat] = newSettings[cat].map(s =>
              s.key === key ? { ...s, value: response.data.value, updatedAt: response.data.updatedAt || new Date().toISOString() } : s
            );
          }
          return newSettings;
        });
        setEditingKey(null);
      } else {
        setError(response?.error || 'Failed to save');
        setTimeout(() => setError(null), 3000);
      }
    } catch (e: any) {
      setError(e.message);
      setTimeout(() => setError(null), 3000);
    } finally {
      setSaving(null);
    }
  };

  const handleCreateSetting = async () => {
    try {
      let parsedValue: any = newSetting.value;
      if (newSetting.valueType === 'boolean') {
        parsedValue = newSetting.value === 'true';
      } else if (newSetting.valueType === 'number') {
        parsedValue = parseFloat(newSetting.value);
      } else if (newSetting.valueType === 'json') {
        parsedValue = JSON.parse(newSetting.value);
      }

      const response = await adminApi.createSetting({
        ...newSetting,
        value: parsedValue,
      });
      if (response?.success) {
        setShowCreateModal(false);
        setNewSetting({ key: '', value: '', valueType: 'string', category: 'custom', label: '', description: '' });
        loadSettings();
      } else {
        setError(response?.error || 'Failed to create setting');
        setTimeout(() => setError(null), 3000);
      }
    } catch (e: any) {
      setError(e.message);
      setTimeout(() => setError(null), 3000);
    }
  };

  const formatValue = (value: any, type: string): string => {
    if (type === 'json') return JSON.stringify(value, null, 2);
    if (type === 'boolean') return value ? 'true' : 'false';
    return String(value);
  };

  const parseInputValue = (value: string, type: string): any => {
    if (type === 'boolean') return value === 'true';
    if (type === 'number') return parseFloat(value);
    if (type === 'json') {
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    }
    return value;
  };

  const categories = Object.keys(settings).sort();

  if (loading) {
    return <Container><LoadingState message="Loading system settings..." size="lg" /></Container>;
  }

  return (
    <Container size="xl">
      <PageHeader
        title="System Settings"
        description="Manage all system configuration flags. Changes take effect immediately without code deployment."
        action={
          <Button onClick={() => setShowCreateModal(true)} variant="primary" size="sm">
            + Add Custom Setting
          </Button>
        }
      />

      {error && (
        <Alert variant="danger" className="mb-6" dismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      <Tabs
        items={categories.map(cat => ({
          key: cat,
          label: cat.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
          children: (
            <div className="mt-6">
              <Table<Setting>
                columns={[
                  { key: 'key', header: 'Setting Key', className: 'font-mono text-sm' },
                  { key: 'label', header: 'Label' },
                  { key: 'description', header: 'Description', render: (row) => <span className="text-black/60 text-sm max-w-xs truncate block">{row.description || '—'}</span> },
                  { key: 'valueType', header: 'Type', render: (row) => <Badge variant="info" size="sm">{row.valueType}</Badge> },
                  {
                    key: 'value',
                    header: 'Value',
                    render: (row) => (
                      <div className="flex items-center gap-2">
                        {editingKey === row.key ? (
                          <>
                            <Input
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              placeholder="Enter value..."
                              className="flex-1 min-w-[150px] text-sm"
                              onKeyDown={(e) => e.key === 'Enter' && handleSave(row.key, parseInputValue(editValue, row.valueType))}
                              autoFocus
                            />
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => handleSave(row.key, parseInputValue(editValue, row.valueType))}
                              disabled={saving === row.key}
                            >
                              {saving === row.key ? 'Saving' : 'Save'}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setEditingKey(null)}
                            >
                              Cancel
                            </Button>
                          </>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm bg-white px-2 py-1 rounded max-w-xs truncate block flex-1">
                              {formatValue(row.value, row.valueType)}
                            </span>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setEditValue(formatValue(row.value, row.valueType));
                                setEditingKey(row.key);
                              }}
                            >
                              Edit
                            </Button>
                          </div>
                        )}
                      </div>
                    )
                  },
                  { key: 'updatedAt', header: 'Last Updated', render: (row) => row.updatedAt ? new Date(row.updatedAt).toLocaleString() : '—' },
                ]}
                data={settings[cat]}
                keyExtractor={(row) => row.key}
                striped
                hoverable
              />
            </div>
          )
        }))}
        activeKey={activeTab || categories[0] || ''}
        onChange={setActiveTab}
        variant="line"
      />

      {/* Create Setting Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create Custom Setting"
        size="lg"
      >
        <div className="space-y-3">
          <Input
            label="Setting Key"
            value={newSetting.key}
            onChange={(e) => setNewSetting({ ...newSetting, key: e.target.value })}
            placeholder="exam.custom.feature_name"
            helperText="Use lowercase with dots (e.g., exam.proctoring.custom_feature)"
          />
          <Input
            label="Label"
            value={newSetting.label}
            onChange={(e) => setNewSetting({ ...newSetting, label: e.target.value })}
            placeholder="Human readable label"
          />
          <Input
            label="Description"
            value={newSetting.description}
            onChange={(e) => setNewSetting({ ...newSetting, description: e.target.value })}
            placeholder="What does this setting control?"
          />
          <Input
            label="Category"
            value={newSetting.category}
            onChange={(e) => setNewSetting({ ...newSetting, category: e.target.value })}
            placeholder="exam, proctoring, security, etc."
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-black/70 mb-1">Value Type</label>
              <select
                value={newSetting.valueType}
                onChange={(e) => setNewSetting({ ...newSetting, valueType: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
              >
                <option value="string">String</option>
                <option value="boolean">Boolean</option>
                <option value="number">Number</option>
                <option value="json">JSON</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-black/70 mb-1">Initial Value</label>
              <Input
                value={newSetting.value}
                onChange={(e) => setNewSetting({ ...newSetting, value: e.target.value })}
                placeholder={newSetting.valueType === 'json' ? '{"key": "value"}' : newSetting.valueType === 'boolean' ? 'true/false' : 'value'}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200">
            <Button variant="ghost" size="sm" onClick={() => setShowCreateModal(false)}>Cancel</Button>
            <Button variant="primary" size="sm" onClick={handleCreateSetting}>Create</Button>
          </div>
        </div>
      </Modal>
    </Container>
  );
}