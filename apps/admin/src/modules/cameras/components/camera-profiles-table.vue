<template>
	<el-card
		shadow="never"
		body-class="p-0!"
	>
		<template #header>
			<h2 class="text-card-title m-0">{{ t('camerasModule.profiles.title') }}</h2>
		</template>

		<el-table
			:data="camera.profiles"
			row-key="id"
			data-test-id="camera-profiles-table"
		>
			<el-table-column
				:label="t('camerasModule.profiles.columns.name')"
				min-width="90"
			>
				<template #default="{ row }">
					{{ cameraProfileName(row, t) }}
				</template>
			</el-table-column>

			<el-table-column
				v-if="known((profile) => profile.width)"
				:label="t('camerasModule.profiles.columns.resolution')"
				min-width="110"
			>
				<template #default="{ row }">
					{{ resolution(row) }}
				</template>
			</el-table-column>

			<el-table-column
				v-if="known((profile) => profile.fps)"
				:label="t('camerasModule.profiles.columns.fps')"
				min-width="55"
			>
				<template #default="{ row }">
					{{ row.fps ?? EMPTY }}
				</template>
			</el-table-column>

			<el-table-column
				v-if="known((profile) => profile.videoCodec)"
				:label="t('camerasModule.profiles.columns.videoCodec')"
				min-width="75"
			>
				<template #default="{ row }">
					{{ codecLabel(row.videoCodec) ?? EMPTY }}
				</template>
			</el-table-column>

			<el-table-column
				v-if="known((profile) => profile.audioCodec)"
				:label="t('camerasModule.profiles.columns.audioCodec')"
				min-width="75"
			>
				<template #default="{ row }">
					{{ codecLabel(row.audioCodec) ?? EMPTY }}
				</template>
			</el-table-column>

			<el-table-column
				:label="t('camerasModule.profiles.columns.availability')"
				min-width="125"
			>
				<template #default="{ row }">
					<status-tag
						:status="row.available ? 'ok' : 'warn'"
						:label="row.available ? t('camerasModule.profiles.available') : t('camerasModule.profiles.unavailable')"
					/>
				</template>
			</el-table-column>

			<el-table-column
				v-if="camera.profiles.some((profile) => !profile.available)"
				:label="t('camerasModule.profiles.columns.reason')"
				min-width="160"
			>
				<template #default="{ row }">
					<span
						v-if="!row.available"
						class="text-help"
					>
						{{ reasonSentence(row.unavailableReason) }}
					</span>
				</template>
			</el-table-column>
		</el-table>
	</el-card>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

import { ElCard, ElTable, ElTableColumn } from 'element-plus';

import { StatusTag } from '../../../common';
import { cameraProfileName, codecLabel } from '../cameras.utils';
import type { ICameraProfile } from '../store';

import type { ICameraProfilesTableProps } from './camera-profiles-table.types';
import { cameraReasonSentenceKey } from './camera-profiles-table.types';

defineOptions({
	name: 'CameraProfilesTable',
});

const props = defineProps<ICameraProfilesTableProps>();

const { t } = useI18n();

const EMPTY = '—';

// A column no profile has a value for is left out: some providers tell only the name and the state
const known = (value: (profile: ICameraProfile) => unknown): boolean => props.camera.profiles.some((profile) => value(profile) !== null);

const resolution = (profile: ICameraProfile): string =>
	profile.width !== null && profile.height !== null ? `${profile.width} × ${profile.height}` : EMPTY;

const reasonSentence = (code: string | null): string => t(cameraReasonSentenceKey(code));
</script>
