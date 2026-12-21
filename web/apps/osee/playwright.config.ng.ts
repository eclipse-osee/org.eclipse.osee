/*********************************************************************
 * Copyright (c) 2024 Boeing
 *
 * This program and the accompanying materials are made
 * available under the terms of the Eclipse Public License 2.0
 * which is available at https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     Boeing - initial API and implementation
 **********************************************************************/
import { devices, type PlaywrightTestConfig } from '@ngx-playwright/test';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_BASE } from './playwright/shared/test-config';

const __dirname = dirname(fileURLToPath(import.meta.url));

const config: PlaywrightTestConfig = {
	workers: process.env['CI'] ? 3 : undefined,
	timeout: process.env['CI'] ? 45000 : 30000,
	// No retries: every test runs once, so a failure is captured on its first (and only) attempt
	// with artifacts reflecting the actual failing state -- not a retry that ran against
	// already-mutated state.
	retries: 0,
	use: {
		channel: 'chromium',
		headless: true,
		baseURL: APP_BASE,
		// Capture full diagnostics on the first-run failure (no retries), so a CI failure is
		// debuggable from its actual failing attempt: screenshot, video, and a replayable trace
		// (`npx playwright show-trace <trace.zip>`). Retained only on failure to keep passing
		// runs cheap.
		screenshot: 'only-on-failure',
		trace: 'retain-on-failure',
		video: 'retain-on-failure',
	},

	testDir: join(__dirname, 'playwright/specs'),
	testMatch: '**/*.e2e-spec.ts',
	reportSlowTests: {
		max: 5, // 5 is the default
		threshold: 60000,
	},

	reporter: [
		[process.env['GITHUB_ACTION'] ? 'github' : 'list'],
		['junit', { outputFile: join(__dirname, 'results/junit.xml') }],
		['json', { outputFile: 'results/results.json' }],
	],
	projects: [
		{
			name: 'Setup',
			testMatch: 'playwright/specs/setup/setup.e2e-spec.ts',
		},
		{
			name: 'MIM Demo Init',
			testMatch: 'playwright/specs/mim/setup/mim-demo-init.e2e-spec.ts',
			dependencies: ['Setup'],
		},
		{
			name: 'MIM Commit Demo Branch',
			use: { ...devices['Desktop Chrome'] },
			testMatch:
				'playwright/specs/mim/setup/commit-demo-branch.e2e-spec.ts',
			dependencies: ['MIM Demo Init'],
		},
		{
			name: 'SCA Demo Init',
			testMatch: 'playwright/specs/sca/setup/sca-demo-init.e2e-spec.ts',
			dependencies: ['Setup'],
		},
		{
			name: 'MIM Tests',
			use: { ...devices['Desktop Chrome'] },
			testDir: 'playwright/specs/mim/tests',
			dependencies: ['MIM Commit Demo Branch'],
		},
		{
			name: 'Zenith Tests',
			use: { ...devices['Desktop Chrome'] },
			testDir: 'playwright/specs/zenith/tests',
			dependencies: ['Setup'],
		},
		{
			name: 'SCA Tests',
			use: { ...devices['Desktop Chrome'] },
			testDir: 'playwright/specs/sca/tests',
			dependencies: ['SCA Demo Init'],
		},
		{
			name: 'PLConfig Tests',
			use: { ...devices['Desktop Chrome'] },
			testDir: 'playwright/specs/plconfig/tests',
			dependencies: ['Setup'],
		},
		{
			name: 'Profile Tests',
			use: { ...devices['Desktop Chrome'] },
			testDir: 'playwright/specs/profile/tests',
			dependencies: ['Setup'],
		},
		{
			name: 'Navigation Tests',
			use: { ...devices['Desktop Chrome'] },
			testDir: 'playwright/specs/navigation/tests',
			dependencies: ['Setup'],
		},
		{
			name: 'Layout Tests',
			use: { ...devices['Desktop Chrome'] },
			testDir: 'playwright/specs/layout/tests',
			dependencies: ['Setup'],
		},
		{
			name: 'Dispatch Demo Init',
			testMatch:
				'playwright/specs/dispatch/setup/dispatch-demo-init.e2e-spec.ts',
			dependencies: ['Setup'],
		},
		{
			name: 'Dispatch Tests',
			use: { ...devices['Desktop Chrome'] },
			testDir: 'playwright/specs/dispatch/tests',
			dependencies: ['Dispatch Demo Init'],
		},
		{
			name: 'Artifact Explorer Tests',
			use: { ...devices['Desktop Chrome'] },
			testDir: 'playwright/specs/artifact-explorer/tests',
			dependencies: ['Setup'],
		},
		{
			name: 'Artifact Table Tests',
			use: { ...devices['Desktop Chrome'] },
			testDir: 'playwright/specs/artifact-table/tests',
			dependencies: ['Setup'],
		},
		{
			name: 'Actra Tests',
			use: { ...devices['Desktop Chrome'] },
			testDir: 'playwright/specs/actra/tests',
			dependencies: ['Setup'],
		},
	],
};

export default config;
