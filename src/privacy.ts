export interface PrivacyPolicy {
  version: string;
  dataCollection: string[];
  localStorageUsage: string[];
  externalServices: string[];
  updatesAndContact: string[];
}

export const PRIVACY_POLICY: PrivacyPolicy = {
  version: '2026-12-21',
  dataCollection: [
    'BondLab runs primarily in your browser and does not require account registration.',
    'Molecule edits, challenge progress, and interactions are processed locally on your device.',
    'No personal profile data is intentionally collected by default.',
  ],
  localStorageUsage: [
    'Theme preference is stored locally so the app remembers light or dark mode.',
    'Language selection is stored locally to keep your preferred locale.',
    'Whether atom symbols and the dipole arrow are shown is stored locally.',
    'Quick-start onboarding completion is stored locally so returning visitors are not shown the same guide automatically.',
    'No account identity data is stored in local storage by default.',
  ],
  externalServices: [
    'By default, BondLab works without sending molecule data to external APIs.',
    'If optional AI-assisted features are enabled in the future, service usage will be disclosed in-app before activation.',
    'Any API keys used for optional integrations should be stored securely and never committed to the repository.',
  ],
  updatesAndContact: [
    'This policy may be updated as features evolve; the version date above reflects the latest change.',
    'For privacy questions or removal requests, contact us at contact@orangely.xyz.',
  ],
};
