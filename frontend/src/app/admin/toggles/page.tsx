'use client';

import { useState, useEffect } from 'react';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import {
  Container,
  Card,
  Badge,
  Section,
  PageHeader,
  Alert,
  LoadingState,
  Divider,
} from '@/components/ui/design-system';
import { adminApi } from '@/services/api';

interface ToggleFeature {
  key: string;
  label: string;
  description: string;
  category: string;
  settingKey: string;
  icon: string;
}

const TOGGLE_FEATURES: ToggleFeature[] = [
  // Exam Core
  { key: 'exams', label: 'Exam System', description: 'Enable/disable all exam functionality', category: 'Exam Core', settingKey: 'exam.enabled', icon: '📝' },
  { key: 'proctoring', label: 'AI Proctoring', description: 'Camera monitoring, face detection, violation tracking', category: 'Exam Core', settingKey: 'exam.proctoring.enabled', icon: '📹' },
  { key: 'force_camera', label: 'Force Camera', description: 'Block exam start if camera access denied', category: 'Exam Core', settingKey: 'exam.proctoring.force_camera', icon: '📷' },
  { key: 'immediate_results', label: 'Immediate Results', description: 'Show results instantly after submission', category: 'Exam Core', settingKey: 'exam.result.immediate', icon: '⚡' },

  // Security
  { key: 'session_binding', label: 'Session Binding', description: 'One device per attempt, prevent re-entry', category: 'Security', settingKey: 'exam.security.session_binding.enabled', icon: '🔗' },
  { key: 'block_vpn', label: 'VPN/Proxy Detection', description: 'Block access from VPN, proxy, hosting IPs', category: 'Security', settingKey: 'exam.security.block_vpn', icon: '🛡️' },
  { key: 'question_encryption', label: 'Question Encryption', description: 'AES-256-GCM encryption at rest with time windows', category: 'Security', settingKey: 'exam.security.question_encryption.enabled', icon: '🔐' },
  { key: 'seb', label: 'Safe Exam Browser', description: 'Require SEB client for exam access', category: 'Security', settingKey: 'exam.seb.enabled', icon: '🖥️' },

  // Admissions
  { key: 'registration', label: 'Student Registration', description: 'Allow new student signups', category: 'Admissions', settingKey: 'registration.enabled', icon: '📝' },
  { key: 'admissions', label: 'Admission Forms', description: 'Open admission form submissions', category: 'Admissions', settingKey: 'admission.forms_open', icon: '📋' },
  { key: 'counseling', label: 'Counseling', description: 'Enable counseling seat allocation', category: 'Admissions', settingKey: 'admission.counseling.enabled', icon: '🎓' },

  // System
  { key: 'payments', label: 'Payments', description: 'Enable payment processing', category: 'System', settingKey: 'payments.enabled', icon: '💳' },
  { key: 'maintenance', label: 'Maintenance Mode', description: 'Show maintenance page to all non-admin users', category: 'System', settingKey: 'maintenance.mode', icon: '⚙️' },
];

interface ToggleState {
  feature: string;
  enabled: boolean;
  settingKey: string;
}

// Icon component without emoji
const FeatureIcon = ({ icon }: { icon: string }) => (
  <span className="text-xl">{icon}</span>
);

export default function AdminTogglesPage() {
  const [toggles, setToggles] = useState<ToggleState[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadToggles();
  }, []);

  const loadToggles = async () => {
    try {
      const data = await adminApi.getPublicSettings();
      if (data?.success && data?.data) {
        const toggleStates: ToggleState[] = TOGGLE_FEATURES.map(f => ({
          feature: f.key,
          enabled: data.data[f.settingKey] === true || data.data[f.settingKey] === 'true',
          settingKey: f.settingKey,
        }));
        setToggles(toggleStates);
      }
    } catch (e: any) {
      setError(e.message || 'Failed to load toggles');
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = async (featureKey: string, newEnabled: boolean) => {
    const feature = TOGGLE_FEATURES.find(f => f.key === featureKey);
    if (!feature) return;

    setSaving(featureKey);

    try {
      await adminApi.toggleFeature(featureKey, newEnabled);
      setToggles(prev => prev.map(t => t.feature === featureKey ? { ...t, enabled: newEnabled } : t));
    } catch (e: any) {
      setError(e.message || 'Failed to toggle');
      setTimeout(() => setError(null), 3000);
    } finally {
      setSaving(null);
    }
  };

  const categories = [...new Set(TOGGLE_FEATURES.map(f => f.category))];

  if (loading) {
    return <Container><LoadingState message="Loading feature toggles..." size="lg" /></Container>;
  }

  return (
    <Container size="xl">
      <PageHeader
        title="Feature Toggles & System Controls"
        description="Enable or disable system features instantly. Changes apply immediately to all users."
      />

      {error && (
        <Alert variant="danger" className="mb-6" dismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      <div className="space-y-8">
        {categories.map((category) => {
          const features = TOGGLE_FEATURES.filter(f => f.category === category);
          return (
            <Section key={category}>
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold text-black flex items-center gap-3">
                  {category}
                  <Badge variant="primary" size="sm">{features.length} features</Badge>
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {features.map((feature) => {
                  const toggle = toggles.find(t => t.feature === feature.key);
                  const isEnabled = toggle?.enabled ?? false;
                  const isSaving = saving === feature.key;

                  return (
                    <Card
                      key={feature.key}
                      className="p-4 transition-all duration-300"
                      hover
                      highlighted
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <div className="w-10 h-10 rounded-lg flex items-center justify-center text-2xl flex-shrink-0 transition-all duration-300 bg-primary-100">
                            {feature.icon}
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="text-sm font-bold text-black mb-1">{feature.label}</h4>
                            <p className="text-xs text-black/60 mb-2 leading-relaxed line-clamp-2">{feature.description}</p>
                            <div className="flex items-center gap-2 mt-1">
                              <Badge variant={isEnabled ? 'success' : 'danger'} size="xs" dot>
                                {isEnabled ? 'Enabled' : 'Disabled'}
                              </Badge>
                              <span className="text-xs text-black/50 bg-neutral-100 px-2 py-0.5 rounded-full font-mono">
                                {feature.settingKey}
                              </span>
                            </div>
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={isEnabled}
                          onChange={(checked) => handleToggle(feature.key, checked)}
                          disabled={isSaving}
                          size="sm"
                          aria-label={`${feature.label} toggle switch`}
                        />
                      </div>
                    </Card>
                  );
                })}
              </div>
            </Section>
          );
        })}

        {/* Danger Zone - Full Width Card */}
        <Section>
          <Divider children="Emergency Controls" className="mb-8" />
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Card
              className="p-4 h-full transition-all duration-300"
              hover
              highlighted
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <h4 className="text-lg font-bold text-danger-700 mb-2 flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-danger-100 flex items-center justify-center">
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path fillRule="evenodd" d="M12 2a10 10 0 100 20 10 10 0 000-20zm-1 15a1 1 0 112 0 1 1 0 01-2 0zm-1-4a1 1 0 112 0V9a1 1 0 01-2 0V8a1 1 0 012 0v4z" clipRule="evenodd" /></svg>
                    </span>
                    Maintenance Mode
                  </h4>
                  <p className="text-xs text-danger-600 mb-3 leading-relaxed">
                    Blocks all non-admin access. Students cannot access exams or courses.
                    <span className="block font-medium">Use during scheduled maintenance.</span>
                  </p>
                  <div className="flex items-center gap-2 text-xs text-danger-500">
                    <span className="font-mono">maintenance.mode</span>
                  </div>
                </div>
                <ToggleSwitch
                  checked={toggles.find(t => t.feature === 'maintenance')?.enabled ?? false}
                  onChange={(checked) => handleToggle('maintenance', checked)}
                  disabled={saving === 'maintenance'}
                  size="md"
                  aria-label="Maintenance mode toggle"
                />
              </div>
            </Card>

            <Card
              className="p-4 h-full transition-all duration-300"
              hover
              highlighted
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <h4 className="text-lg font-bold text-warning-700 mb-2 flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-warning-100 flex items-center justify-center">
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path fillRule="evenodd" d="M12 2a10 10 0 100 20 10 10 0 000-20zm-1 15a1 1 0 112 0 1 1 0 01-2 0zm-1-4a1 1 0 112 0V9a1 1 0 01-2 0V8a1 1 0 012 0v4z" clipRule="evenodd" /></svg>
                    </span>
                    Emergency: Disable All Exams
                  </h4>
                  <p className="text-xs text-warning-600 mb-3 leading-relaxed">
                    Immediately stops all exam access across the platform.
                    <span className="block font-medium">Use only for critical system emergencies.</span>
                  </p>
                  <div className="flex items-center gap-2 text-xs text-warning-500">
                    <span className="font-mono">exam.enabled</span>
                  </div>
                </div>
                <ToggleSwitch
                  checked={toggles.find(t => t.feature === 'exams')?.enabled ?? false}
                  onChange={(checked) => handleToggle('exams', checked)}
                  disabled={saving === 'exams'}
                  size="md"
                  aria-label="Disable all exams toggle"
                />
              </div>
            </Card>
          </div>
        </Section>
      </div>
    </Container>
  );
}