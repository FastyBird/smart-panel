<template>
	<view-header
		:title="t('spacesModule.wizard.title')"
		:subtitle="t('spacesModule.subHeadings.wizard')"
		icon="mdi:wizard-hat"
		left="close"
		:on-back="handleCancel"
	/>

	<app-breadcrumbs :items="breadcrumbs" />

	<!-- Template 9: stepper card, centred step card and the sticky footer, scrolling as one page. The phone page scrolls
	     in the main area, so there the column only fills it; the footer sits at the bottom either way -->
	<div
		:class="['flex flex-col', isPhone ? 'min-h-full' : 'flex-1 min-h-0 overflow-y-auto']"
		data-test-id="spaces-wizard-scroll"
	>
		<div class="page-pad pb-0! flex-1 box-border flex flex-col">
			<wizard-shell
				:steps="shellSteps"
				:current="`step-${currentStep}`"
				:busy="isLoading"
				:next-label="currentStep === STEP_COUNT - 1 ? t('spacesModule.buttons.finish.title') : undefined"
				:navigable="false"
				step-width="table"
				class="flex-1"
				@back="prevStep"
				@next="onNext"
				@cancel="handleCancel"
			>
				<!-- The footer waits while the wizard loads or saves; the mask keeps the step itself from being edited meanwhile -->
				<div
					v-loading="isLoading"
					class="flex flex-col p-4"
					data-test-id="spaces-wizard-step"
				>
					<!-- Step 1: Spaces -->
					<template v-if="currentStep === 0">
						<el-alert
							type="info"
							:title="t('spacesModule.wizard.steps.spaces.alertTitle')"
							:description="t('spacesModule.wizard.steps.spaces.alertDescription')"
							:closable="false"
							show-icon
							class="!mb-4 shrink-0"
						/>

						<el-scrollbar class="flex-1 overflow-hidden h-full">
							<template v-if="proposedSpaces.length > 0">
								<h4 class="my-2 font-medium">
									{{ t('spacesModule.wizard.steps.spaces.proposed') }}
								</h4>

								<div
									v-for="(space, index) in proposedSpaces"
									:key="index"
									class="flex items-center gap-3 flex-wrap p-2"
								>
									<el-checkbox
										:aria-label="t('application.table.selectRow', { name: space.name })"
										:model-value="space.selected"
										@change="() => toggleProposedSpace(index)"
									/>
									<div class="grow-1 flex items-center gap-1 min-w-[150px]">
										<!-- Read mode (default) -->
										<template v-if="!space.editing">
											{{ space.name }}
											<el-button
												:aria-label="t('application.aria.rename', { name: space.name })"
												link
												size="small"
												@click="handleStartEditingProposedName(index)"
											>
												<el-icon :size="14">
													<icon icon="mdi:pencil" />
												</el-icon>
											</el-button>
										</template>

										<!-- Edit mode -->
										<el-input
											v-else
											:ref="(el: any) => setProposedEditInputRef(index, el)"
											v-model="space.editName"
											size="small"
											class="max-w-[250px]!"
											@keyup.enter="handleConfirmProposedNameEdit(index)"
											@keyup.esc="handleDiscardProposedNameEdit(index)"
											@blur="handleConfirmProposedNameEdit(index)"
										/>
									</div>
									<el-tag
										size="small"
										type="info"
									>
										{{ space.deviceCount }} {{ t('spacesModule.wizard.devices') }}
									</el-tag>
									<el-select
										v-model="space.type"
										size="small"
										class="w-[120px]!"
										@change="() => onSpaceTypeChange(space)"
									>
										<el-option
											:label="t('spacesModule.fields.spaces.type.options.room')"
											:value="SpaceType.ROOM"
										/>
										<el-option
											:label="t('spacesModule.fields.spaces.type.options.zone')"
											:value="SpaceType.ZONE"
										/>
									</el-select>
									<el-select
										v-model="space.category"
										size="small"
										:placeholder="t('spacesModule.fields.spaces.category.placeholder')"
										:clearable="space.type === SpaceType.ROOM"
										:required="space.type === SpaceType.ZONE"
										class="w-[180px]!"
										@change="() => onCategoryChange(space)"
									>
										<!-- Grouped categories for zones -->
										<template v-if="space.type === SpaceType.ZONE">
											<el-option-group
												v-for="group in getCategoryGroups(space.type)"
												:key="group.key"
												:label="t(`spacesModule.fields.spaces.category.groups.${group.key}`)"
											>
												<el-option
													v-for="category in group.categories"
													:key="category"
													:label="t(`spacesModule.fields.spaces.category.options.${category}`)"
													:value="category"
												>
													<span class="flex items-center gap-2">
														<el-icon v-if="getCategoryTemplates(space.type)[category]">
															<icon :icon="getCategoryTemplates(space.type)[category]?.icon ?? ''" />
														</el-icon>
														{{ t(`spacesModule.fields.spaces.category.options.${category}`) }}
													</span>
												</el-option>
											</el-option-group>
										</template>
										<!-- Flat list for rooms -->
										<template v-else>
											<el-option
												v-for="category in getCategoryOptions(space.type)"
												:key="category"
												:label="t(`spacesModule.fields.spaces.category.options.${category}`)"
												:value="category"
											>
												<span class="flex items-center gap-2">
													<el-icon v-if="getCategoryTemplates(space.type)[category]">
														<icon :icon="getCategoryTemplates(space.type)[category]?.icon ?? ''" />
													</el-icon>
													{{ t(`spacesModule.fields.spaces.category.options.${category}`) }}
												</span>
											</el-option>
										</template>
									</el-select>
									<el-button
										:aria-label="t('application.aria.remove', { name: space.name })"
										size="small"
										type="warning"
										plain
										@click="removeProposedSpace(index)"
									>
										<template #icon>
											<icon icon="mdi:trash" />
										</template>
									</el-button>
								</div>
							</template>

							<el-alert
								v-else-if="matchedSpaces.length === 0"
								type="info"
								:title="t('spacesModule.wizard.steps.spaces.noProposals')"
								:closable="false"
								show-icon
								class="!mb-4"
							/>

							<!-- Matched existing spaces (proposals that match existing spaces) -->
							<template v-if="aggregatedMatchedSpaces.length > 0">
								<h4 class="my-2 font-medium">
									{{ t('spacesModule.wizard.steps.spaces.matchedExisting') }}
								</h4>

								<div
									v-for="aggregated in aggregatedMatchedSpaces"
									:key="aggregated.existingSpace.id"
									class="flex items-center gap-3 flex-wrap p-2"
								>
									<el-checkbox
										:aria-label="t('application.table.selectRow', { name: aggregated.existingSpace.name })"
										:model-value="true"
										disabled
									/>
									<span class="grow-1 min-w-0">
										<template v-if="aggregated.matchCount === 1">
											{{ aggregated.proposedNames[0] }}
											<span class="text-secondary text-sm ml-2">
												→ {{ t('spacesModule.wizard.steps.spaces.matchedWith', { name: aggregated.existingSpace.name }) }}
											</span>
										</template>
										<template v-else>
											<span class="text-regular">
												{{
													t('spacesModule.wizard.steps.spaces.multipleMatchedWith', {
														count: aggregated.matchCount,
														name: aggregated.existingSpace.name,
													})
												}}
											</span>
										</template>
									</span>
									<el-tag
										size="small"
										type="info"
									>
										{{ aggregated.totalDeviceCount }} {{ t('spacesModule.wizard.devices') }}
									</el-tag>
									<el-tag
										size="small"
										type="success"
									>
										{{ t('spacesModule.wizard.steps.spaces.existingTag') }}
									</el-tag>
								</div>
							</template>

							<template v-if="unmatchedExistingSpaces.length > 0">
								<h4 class="my-2 font-medium">
									{{ t('spacesModule.wizard.steps.spaces.existing') }}
								</h4>

								<div class="flex flex-wrap gap-2">
									<el-tag
										v-for="space in unmatchedExistingSpaces"
										:key="space.id"
										size="large"
									>
										{{ space.name }}
									</el-tag>
								</div>
							</template>

							<template v-if="customSpaces.length > 0">
								<h4 class="my-2 font-medium">
									{{ t('spacesModule.wizard.steps.spaces.custom') }}
								</h4>

								<div
									v-for="(space, index) in customSpaces"
									:key="index"
									class="flex items-center gap-3 flex-wrap p-2"
								>
									<el-checkbox
										:aria-label="t('application.table.selectRow', { name: space.name })"
										:model-value="space.selected"
										@change="() => toggleCustomSpace(index)"
									/>
									<div class="grow-1 flex items-center gap-1 min-w-[150px]">
										<!-- Read mode (default) -->
										<template v-if="!space.editing">
											{{ space.name }}
											<el-button
												:aria-label="t('application.aria.rename', { name: space.name })"
												link
												size="small"
												@click="handleStartEditingCustomName(index)"
											>
												<el-icon :size="14">
													<icon icon="mdi:pencil" />
												</el-icon>
											</el-button>
										</template>

										<!-- Edit mode -->
										<el-input
											v-else
											:ref="(el: any) => setCustomEditInputRef(index, el)"
											v-model="space.editName"
											size="small"
											class="max-w-[250px]"
											@keyup.enter="handleConfirmCustomNameEdit(index)"
											@keyup.esc="handleDiscardCustomNameEdit(index)"
											@blur="handleConfirmCustomNameEdit(index)"
										/>
									</div>
									<el-select
										v-model="space.type"
										size="small"
										class="w-[120px]!"
										@change="() => onSpaceTypeChange(space)"
									>
										<el-option
											:label="t('spacesModule.fields.spaces.type.options.room')"
											:value="SpaceType.ROOM"
										/>
										<el-option
											:label="t('spacesModule.fields.spaces.type.options.zone')"
											:value="SpaceType.ZONE"
										/>
									</el-select>
									<el-select
										v-model="space.category"
										size="small"
										:placeholder="t('spacesModule.fields.spaces.category.placeholder')"
										:clearable="space.type === SpaceType.ROOM"
										:required="space.type === SpaceType.ZONE"
										class="w-[180px]!"
										@change="() => onCategoryChange(space)"
									>
										<!-- Grouped categories for zones -->
										<template v-if="space.type === SpaceType.ZONE">
											<el-option-group
												v-for="group in getCategoryGroups(space.type)"
												:key="group.key"
												:label="t(`spacesModule.fields.spaces.category.groups.${group.key}`)"
											>
												<el-option
													v-for="category in group.categories"
													:key="category"
													:label="t(`spacesModule.fields.spaces.category.options.${category}`)"
													:value="category"
												>
													<span class="flex items-center gap-2">
														<el-icon v-if="getCategoryTemplates(space.type)[category]">
															<icon :icon="getCategoryTemplates(space.type)[category]?.icon ?? ''" />
														</el-icon>
														{{ t(`spacesModule.fields.spaces.category.options.${category}`) }}
													</span>
												</el-option>
											</el-option-group>
										</template>
										<!-- Flat list for rooms -->
										<template v-else>
											<el-option
												v-for="category in getCategoryOptions(space.type)"
												:key="category"
												:label="t(`spacesModule.fields.spaces.category.options.${category}`)"
												:value="category"
											>
												<span class="flex items-center gap-2">
													<el-icon v-if="getCategoryTemplates(space.type)[category]">
														<icon :icon="getCategoryTemplates(space.type)[category]?.icon ?? ''" />
													</el-icon>
													{{ t(`spacesModule.fields.spaces.category.options.${category}`) }}
												</span>
											</el-option>
										</template>
									</el-select>
									<el-button
										:aria-label="t('application.aria.remove', { name: space.name })"
										size="small"
										type="warning"
										plain
										@click="removeCustomSpace(index)"
									>
										<template #icon>
											<icon icon="mdi:trash" />
										</template>
									</el-button>
								</div>
							</template>

							<h4 class="my-2 font-medium">
								{{ t('spacesModule.wizard.steps.spaces.addManual') }}
							</h4>
							<div class="flex items-center gap-3 p-2">
								<el-input
									v-model="newSpaceName"
									:placeholder="t('spacesModule.wizard.steps.spaces.placeholder')"
								/>
								<el-button
									type="primary"
									:disabled="!newSpaceName.trim()"
									@click="handleAddSpace"
								>
									{{ t('spacesModule.buttons.add.title') }}
								</el-button>
							</div>
						</el-scrollbar>
					</template>

					<!-- Step 2: Displays -->
					<template v-if="currentStep === 1">
						<el-alert
							type="info"
							:title="t('spacesModule.wizard.steps.displays.alertTitle')"
							:description="t('spacesModule.wizard.steps.displays.alertDescription')"
							:closable="false"
							show-icon
							class="!mb-4 shrink-0"
						/>

						<el-table
							:data="sortedDisplays"
							class="w-full flex-grow"
							table-layout="fixed"
						>
							<template #empty>
								<div class="h-full w-full leading-normal">
									<el-result class="h-full w-full">
										<template #icon>
											<icon-with-child :size="80">
												<template #primary>
													<icon icon="mdi:monitor" />
												</template>
												<template #secondary>
													<icon icon="mdi:information" />
												</template>
											</icon-with-child>
										</template>

										<template #title>
											{{ t('spacesModule.wizard.steps.displays.noDisplays') }}
										</template>
									</el-result>
								</div>
							</template>

							<el-table-column
								prop="name"
								:label="t('spacesModule.wizard.displayName')"
								min-width="200"
							>
								<template #default="{ row }">
									<div>
										<template v-if="row.name">
											<div class="font-medium">{{ row.name }}</div>
											<div class="text-xs text-secondary mt-1">
												{{ row.macAddress }}
											</div>
										</template>
										<template v-else>
											<div class="font-medium">{{ row.macAddress }}</div>
										</template>
									</div>
								</template>
							</el-table-column>

							<el-table-column
								:label="t('spacesModule.wizard.assignedSpace')"
								width="250"
							>
								<template #default="{ row }">
									<el-select
										:model-value="displayAssignments[row.id]"
										:placeholder="t('spacesModule.wizard.selectSpace')"
										clearable
										class="w-full"
										@update:model-value="(val: string | null) => setDisplayAssignment(row.id, val)"
									>
										<el-option
											v-for="space in roomSpaces"
											:key="space.id"
											:label="space.name"
											:value="space.id"
										>
											<div class="flex items-center gap-2">
												<icon
													:icon="getSpaceIcon(space)"
													class="w-4 h-4"
												/>
												<span>{{ space.name }}</span>
											</div>
										</el-option>
									</el-select>
								</template>
							</el-table-column>
						</el-table>
					</template>

					<!-- Step 3: Devices -->
					<template v-if="currentStep === 2">
						<el-alert
							type="info"
							:title="t('spacesModule.wizard.steps.devices.alertTitle')"
							:description="t('spacesModule.wizard.steps.devices.alertDescription')"
							:closable="false"
							show-icon
							class="!mb-4 shrink-0"
						/>

						<el-table
							:data="sortedDevices"
							class="h-full w-full flex-grow"
							table-layout="fixed"
						>
							<template #empty>
								<div class="h-full w-full leading-normal">
									<el-result class="h-full w-full">
										<template #icon>
											<icon-with-child :size="80">
												<template #primary>
													<icon icon="mdi:devices" />
												</template>
												<template #secondary>
													<icon icon="mdi:information" />
												</template>
											</icon-with-child>
										</template>

										<template #title>
											{{ t('spacesModule.wizard.steps.devices.noDevices') }}
										</template>
									</el-result>
								</div>
							</template>

							<el-table-column
								prop="name"
								:label="t('spacesModule.wizard.deviceName')"
								min-width="200"
							>
								<template #default="{ row }">
									<div>
										<div>{{ row.name }}</div>
										<div
											v-if="row.description"
											class="text-xs text-secondary mt-1"
										>
											{{ row.description }}
										</div>
									</div>
								</template>
							</el-table-column>

							<el-table-column
								:label="t('spacesModule.wizard.assignedSpace')"
								width="250"
							>
								<template #default="{ row }">
									<el-select
										:model-value="deviceAssignments[row.id]"
										:placeholder="t('spacesModule.wizard.selectSpace')"
										clearable
										class="w-full"
										@update:model-value="(val: string | null) => setDeviceAssignment(row.id, val)"
									>
										<el-option
											v-for="space in roomSpaces"
											:key="space.id"
											:label="space.name"
											:value="space.id"
										>
											<div class="flex items-center gap-2">
												<icon
													:icon="getSpaceIcon(space)"
													class="w-4 h-4"
												/>
												<span>{{ space.name }}</span>
											</div>
										</el-option>
									</el-select>
								</template>
							</el-table-column>

							<!-- Optional zones column (advanced mode) -->
							<el-table-column
								v-if="showAdvancedZones && assignableZones.length > 0"
								:label="t('spacesModule.wizard.zones')"
								width="250"
							>
								<template #default="{ row }">
									<el-select
										:model-value="zoneAssignments[row.id] || []"
										multiple
										clearable
										collapse-tags
										:placeholder="t('spacesModule.wizard.selectZones')"
										class="w-full"
										@update:model-value="(val: string[]) => setDeviceZones(row.id, val)"
									>
										<el-option
											v-for="zone in assignableZones"
											:key="zone.id"
											:label="zone.name"
											:value="zone.id"
										/>
									</el-select>
								</template>
							</el-table-column>
						</el-table>
					</template>

					<!-- Step 4: Summary -->
					<template v-if="currentStep === 3">
						<el-alert
							type="info"
							:title="t('spacesModule.wizard.steps.summary.alertTitle')"
							:description="t('spacesModule.wizard.steps.summary.alertDescription')"
							:closable="false"
							show-icon
							class="!mb-4 shrink-0"
						/>

						<div class="grid grid-cols-2 tl:grid-cols-5 gap-4 text-center my-4 shrink-0">
							<div>
								<div class="text-2xl font-bold text-blue-600">{{ summary.spaceCount }}</div>
								<div class="text-sm text-secondary">{{ t('spacesModule.wizard.summary.totalSpaces') }}</div>
							</div>
							<div>
								<div class="text-2xl font-bold text-green-600">{{ summary.assignedDevices }}</div>
								<div class="text-sm text-secondary">{{ t('spacesModule.wizard.summary.assignedDevices') }}</div>
							</div>
							<el-tooltip
								:content="t('spacesModule.wizard.summary.clickToAssignDevices')"
								placement="top"
								:disabled="summary.unassignedDevices === 0"
							>
								<div
									:class="{ 'cursor-pointer': summary.unassignedDevices > 0 }"
									@click="summary.unassignedDevices > 0 && (showUnassignedDevicesDialog = true)"
								>
									<div class="text-2xl font-bold text-yellow-600">{{ summary.unassignedDevices }}</div>
									<div class="text-sm text-secondary">{{ t('spacesModule.wizard.summary.unassignedDevices') }}</div>
								</div>
							</el-tooltip>
							<div>
								<div class="text-2xl font-bold text-green-600">{{ summary.assignedDisplays }}</div>
								<div class="text-sm text-secondary">{{ t('spacesModule.wizard.summary.assignedDisplays') }}</div>
							</div>
							<el-tooltip
								:content="t('spacesModule.wizard.summary.clickToAssignDisplays')"
								placement="top"
								:disabled="summary.unassignedDisplays === 0"
							>
								<div
									:class="{ 'cursor-pointer': summary.unassignedDisplays > 0 }"
									@click="summary.unassignedDisplays > 0 && (showUnassignedDisplaysDialog = true)"
								>
									<div class="text-2xl font-bold text-yellow-600">{{ summary.unassignedDisplays }}</div>
									<div class="text-sm text-secondary">{{ t('spacesModule.wizard.summary.unassignedDisplays') }}</div>
								</div>
							</el-tooltip>
						</div>

						<template v-if="allSpaces.length > 0">
							<h4 class="mb-2 font-medium">
								{{ t('spacesModule.wizard.summary.bySpace') }}
							</h4>

							<el-table
								:data="spaceSummaryData"
								class="h-full w-full flex-grow"
								table-layout="fixed"
							>
								<el-table-column
									prop="name"
									:label="t('spacesModule.wizard.spaceName')"
								>
									<template #default="{ row }">
										<div class="flex items-center gap-2">
											<icon
												:icon="getSpaceIcon(row)"
												class="w-4 h-4"
											/>
											<span>{{ row.name }}</span>
											<el-tag
												size="small"
												:type="row.type === SpaceType.ROOM ? 'primary' : 'info'"
												class="ml-2"
											>
												{{ row.type === SpaceType.ROOM ? t('spacesModule.misc.types.room') : t('spacesModule.misc.types.zone') }}
											</el-tag>
											<el-tag
												v-if="row.devices === 0 && row.type === SpaceType.ROOM"
												size="small"
												type="warning"
												class="ml-1"
											>
												{{ t('spacesModule.wizard.summary.noDevices') }}
											</el-tag>
										</div>
									</template>
								</el-table-column>
								<el-table-column
									prop="devices"
									:label="t('spacesModule.wizard.devices')"
									width="120"
									align="center"
								/>
								<el-table-column
									prop="displays"
									:label="t('spacesModule.wizard.displays')"
									width="120"
									align="center"
								/>
							</el-table>
						</template>
					</template>

					<!-- Unassigned Devices Dialog -->
					<el-dialog
						v-model="showUnassignedDevicesDialog"
						:title="t('spacesModule.wizard.summary.unassignedDevicesTitle')"
					>
						<el-table
							:data="unassignedDevicesList"
							class="max-h-[70vh] w-full"
							table-layout="fixed"
							max-height="70vh"
							stripe
						>
							<el-table-column
								prop="name"
								:label="t('spacesModule.wizard.deviceName')"
							/>
							<el-table-column
								:label="t('spacesModule.wizard.assignedSpace')"
								width="200"
							>
								<template #default="{ row }">
									<el-select
										:model-value="deviceAssignments[row.id]"
										:placeholder="t('spacesModule.wizard.selectSpace')"
										clearable
										class="w-full"
										@update:model-value="(val: string | null) => setDeviceAssignment(row.id, val)"
									>
										<el-option
											v-for="space in roomSpaces"
											:key="space.id"
											:label="space.name"
											:value="space.id"
										>
											<div class="flex items-center gap-2">
												<icon
													:icon="getSpaceIcon(space)"
													class="w-4 h-4"
												/>
												<span>{{ space.name }}</span>
											</div>
										</el-option>
									</el-select>
								</template>
							</el-table-column>
						</el-table>
					</el-dialog>

					<!-- Unassigned Displays Dialog -->
					<el-dialog
						v-model="showUnassignedDisplaysDialog"
						:title="t('spacesModule.wizard.summary.unassignedDisplaysTitle')"
					>
						<el-table
							:data="unassignedDisplaysList"
							class="max-h-[70vh] w-full"
							table-layout="fixed"
							max-height="70vh"
							stripe
						>
							<el-table-column :label="t('spacesModule.wizard.displayName')">
								<template #default="{ row }">
									<template v-if="row.name">
										<div class="font-medium">{{ row.name }}</div>
										<div class="text-xs text-secondary">{{ row.macAddress }}</div>
									</template>
									<template v-else>
										<div class="font-medium">{{ row.macAddress }}</div>
									</template>
								</template>
							</el-table-column>
							<el-table-column
								:label="t('spacesModule.wizard.assignedSpace')"
								width="200"
							>
								<template #default="{ row }">
									<el-select
										:model-value="displayAssignments[row.id]"
										:placeholder="t('spacesModule.wizard.selectSpace')"
										clearable
										class="w-full"
										@update:model-value="(val: string | null) => setDisplayAssignment(row.id, val)"
									>
										<el-option
											v-for="space in roomSpaces"
											:key="space.id"
											:label="space.name"
											:value="space.id"
										>
											<div class="flex items-center gap-2">
												<icon
													:icon="getSpaceIcon(space)"
													class="w-4 h-4"
												/>
												<span>{{ space.name }}</span>
											</div>
										</el-option>
									</el-select>
								</template>
							</el-table-column>
						</el-table>
					</el-dialog>
				</div>

				<!-- The Devices step can also assign whole zones; its toggle sits left of Back -->
				<template #actions>
					<el-button
						v-if="currentStep === 2 && assignableZones.length > 0"
						:type="showAdvancedZones ? 'primary' : undefined"
						class="ml-0!"
						data-test-id="spaces-wizard-advanced"
						@click="showAdvancedZones = !showAdvancedZones"
					>
						{{ showAdvancedZones ? t('spacesModule.wizard.basic') : t('spacesModule.wizard.advanced') }}
					</el-button>
				</template>
			</wizard-shell>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationResolvedGeneric, useRoute, useRouter } from 'vue-router';

import {
	ElAlert,
	ElButton,
	ElCheckbox,
	ElDialog,
	ElIcon,
	ElInput,
	ElOption,
	ElOptionGroup,
	ElResult,
	ElScrollbar,
	ElSelect,
	ElTable,
	ElTableColumn,
	ElTag,
	ElTooltip,
	vLoading,
} from 'element-plus';

import { Icon } from '@iconify/vue';

import { AppBreadcrumbs, IconWithChild, ViewHeader, WizardShell, type WizardShellStep, useFlashMessage, useSizeClass } from '../../../common';
import { useSpaceCategories } from '../../../modules/spaces/composables';
import {
	RouteNames,
	type SpaceRoomCategory,
	SpaceType,
	type SpaceZoneCategory,
	isValidCategoryForType,
} from '../../../modules/spaces/spaces.constants';
import { type DeviceInfo, type DisplayInfo, useSpacesWizard } from '../composables';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const flashMessage = useFlashMessage();

const { isPhone, isTabletPortrait } = useSizeClass();

// The list it came from is beside the drawer from tablet landscape, so going back replaces this page there
const replaceOnLeave = computed<boolean>((): boolean => !isPhone.value && !isTabletPortrait.value);

useMeta({
	title: t('spacesModule.meta.spaces.wizard.title'),
});

const {
	isLoading,
	currentStep,
	existingSpaces,
	proposedSpaces,
	customSpaces,
	matchedSpaces,
	availableSpaces,
	deviceAssignments,
	displayAssignments,
	zoneAssignments,
	showAdvancedZones,
	assignableZones,
	fetchProposedSpaces,
	fetchDevices,
	fetchDisplays,
	fetchExistingSpaces,
	createDraftSpacesFromProposals,
	createSpacesFromProposals,
	setDeviceAssignment,
	setDisplayAssignment,
	setDeviceZones,
	applyAssignments,
	nextStep,
	prevStep,
	toggleProposedSpace,
	toggleCustomSpace,
	addManualSpace,
	removeProposedSpace,
	removeCustomSpace,
	startEditingProposedName,
	confirmProposedNameEdit,
	discardProposedNameEdit,
	startEditingCustomName,
	confirmCustomNameEdit,
	discardCustomNameEdit,
	initializeDeviceAssignments,
	initializeDisplayAssignments,
	summary,
} = useSpacesWizard();

const newSpaceName = ref('');
// Use shallowRef for arrays that are replaced entirely, not mutated
const devices = shallowRef<DeviceInfo[]>([]);
const displays = shallowRef<DisplayInfo[]>([]);
const showUnassignedDevicesDialog = ref(false);
const showUnassignedDisplaysDialog = ref(false);

// Refs for inline edit inputs (to enable autofocus)
const proposedEditInputRefs = shallowRef<Map<number, InstanceType<typeof ElInput> | null>>(new Map());
const customEditInputRefs = shallowRef<Map<number, InstanceType<typeof ElInput> | null>>(new Map());

const setProposedEditInputRef = (index: number, el: InstanceType<typeof ElInput> | null): void => {
	if (el) {
		proposedEditInputRefs.value.set(index, el);
	} else {
		proposedEditInputRefs.value.delete(index);
	}
};

const setCustomEditInputRef = (index: number, el: InstanceType<typeof ElInput> | null): void => {
	if (el) {
		customEditInputRefs.value.set(index, el);
	} else {
		customEditInputRefs.value.delete(index);
	}
};

const handleStartEditingProposedName = async (index: number): Promise<void> => {
	startEditingProposedName(index);
	await nextTick();
	proposedEditInputRefs.value.get(index)?.focus?.();
};

const handleStartEditingCustomName = async (index: number): Promise<void> => {
	startEditingCustomName(index);
	await nextTick();
	customEditInputRefs.value.get(index)?.focus?.();
};

// Sorted displays for Step 2 (alphabetically by name, fallback to macAddress)
const sortedDisplays = computed(() => [...displays.value].sort((a, b) => (a.name || a.macAddress).localeCompare(b.name || b.macAddress)));

// Sorted devices for Step 3 (alphabetically by name)
const sortedDevices = computed(() => [...devices.value].sort((a, b) => a.name.localeCompare(b.name)));

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		return [
			{
				label: t('spacesModule.breadcrumbs.spaces.list'),
				route: router.resolve({ name: RouteNames.SPACES }),
			},
			{
				label: t('spacesModule.breadcrumbs.spaces.wizard'),
				route: router.resolve({
					name: RouteNames.SPACES_WIZARD,
					params: {
						type: route.params.type as string,
					},
				}),
			},
		];
	}
);

// Use availableSpaces from composable which handles deduplication
const allSpaces = availableSpaces;

// Only room spaces for device/display assignment (zones cannot have devices directly assigned)
// Sorted alphabetically by name for better UX
const roomSpaces = computed(() => allSpaces.value.filter((space) => space.type === SpaceType.ROOM).sort((a, b) => a.name.localeCompare(b.name)));

// Helper function to get space icon
const getSpaceIcon = (space: { icon?: string | null; type: SpaceType }): string => {
	if (space.icon) {
		return space.icon;
	}
	return space.type === SpaceType.ROOM ? 'mdi:door' : 'mdi:home-floor-1';
};

// Existing spaces that are NOT already shown in matched spaces section
const unmatchedExistingSpaces = computed(() => {
	const matchedIds = new Set(matchedSpaces.value.map((m) => m.existingSpace.id));
	return existingSpaces.value.filter((space) => !matchedIds.has(space.id));
});

// Aggregate matched spaces by existing space ID to avoid duplicate rows
interface AggregatedMatch {
	existingSpace: (typeof existingSpaces.value)[0];
	proposedNames: string[];
	totalDeviceCount: number;
	matchCount: number;
}

const aggregatedMatchedSpaces = computed<AggregatedMatch[]>(() => {
	const byExistingId = new Map<string, AggregatedMatch>();

	for (const matched of matchedSpaces.value) {
		const existing = byExistingId.get(matched.existingSpace.id);
		if (existing) {
			existing.proposedNames.push(matched.proposedName);
			existing.totalDeviceCount += matched.deviceCount;
			existing.matchCount++;
		} else {
			byExistingId.set(matched.existingSpace.id, {
				existingSpace: matched.existingSpace,
				proposedNames: [matched.proposedName],
				totalDeviceCount: matched.deviceCount,
				matchCount: 1,
			});
		}
	}

	return Array.from(byExistingId.values());
});

const spaceSummaryData = computed(() =>
	allSpaces.value.map((space) => ({
		name: space.name,
		type: space.type,
		icon: space.icon,
		devices: summary.value.devicesBySpace[space.id] ?? 0,
		displays: summary.value.displaysBySpace[space.id] ?? 0,
	}))
);

// Unassigned devices for drill-down dialog (sorted alphabetically)
const unassignedDevicesList = computed(() =>
	devices.value.filter((d) => !deviceAssignments.value[d.id]).sort((a, b) => a.name.localeCompare(b.name))
);

// Unassigned displays for drill-down dialog (sorted alphabetically)
const unassignedDisplaysList = computed(() =>
	displays.value.filter((d) => !displayAssignments.value[d.id]).sort((a, b) => (a.name || a.macAddress).localeCompare(b.name || b.macAddress))
);

onMounted(async () => {
	try {
		// Fetch existing data
		await fetchExistingSpaces();
		devices.value = await fetchDevices();
		displays.value = await fetchDisplays();

		// Initialize assignments from current data
		initializeDeviceAssignments(devices.value);
		initializeDisplayAssignments(displays.value);

		// Fetch proposed spaces based on device names
		await fetchProposedSpaces();
	} catch {
		flashMessage.error(t('spacesModule.messages.loadError'));
	}
});

const handleAddSpace = (): void => {
	if (newSpaceName.value.trim()) {
		const result = addManualSpace(newSpaceName.value.trim());
		if (result.success) {
			newSpaceName.value = '';
		} else {
			flashMessage.warning(t('spacesModule.wizard.steps.spaces.duplicateWarning', { name: result.duplicateOf }));
		}
	}
};

const handleConfirmProposedNameEdit = (index: number): void => {
	const result = confirmProposedNameEdit(index);
	if (result.convertedToMatch) {
		flashMessage.info(t('spacesModule.wizard.steps.spaces.convertedToMatch'));
	} else if (result.duplicateOf) {
		flashMessage.warning(t('spacesModule.wizard.steps.spaces.duplicateWarning', { name: result.duplicateOf }));
	}
};

const handleConfirmCustomNameEdit = (index: number): void => {
	const result = confirmCustomNameEdit(index);
	if (result.convertedToMatch) {
		flashMessage.info(t('spacesModule.wizard.steps.spaces.convertedToMatch'));
	} else if (result.duplicateOf) {
		flashMessage.warning(t('spacesModule.wizard.steps.spaces.duplicateWarning', { name: result.duplicateOf }));
	}
};

const handleDiscardProposedNameEdit = (index: number): void => {
	discardProposedNameEdit(index);
};

const handleDiscardCustomNameEdit = (index: number): void => {
	discardCustomNameEdit(index);
};

// Category helpers from composable
const { getCategoryOptions, getCategoryGroups, getCategoryTemplates } = useSpaceCategories();

const onSpaceTypeChange = (space: { type: SpaceType; category: SpaceRoomCategory | SpaceZoneCategory | null; description: string | null }): void => {
	// Clear category if it's no longer valid for the new type
	if (space.category && !isValidCategoryForType(space.category, space.type)) {
		space.category = null;
		space.description = null;
	}
};

const onCategoryChange = (space: { type: SpaceType; category: SpaceRoomCategory | SpaceZoneCategory | null; description: string | null }): void => {
	// Update description from category template when category changes
	if (space.category) {
		const templates = getCategoryTemplates(space.type);
		const template = templates[space.category];
		if (template?.description) {
			space.description = template.description;
		}
	}
};

const validateSpaces = (): boolean => {
	// Check all selected proposed spaces
	for (const space of proposedSpaces.value) {
		if (space.selected && space.type === SpaceType.ZONE && !space.category) {
			flashMessage.error(t('spacesModule.fields.spaces.category.validation.requiredForZone'));
			return false;
		}
	}

	// Check all selected custom spaces
	for (const space of customSpaces.value) {
		if (space.selected && space.type === SpaceType.ZONE && !space.category) {
			flashMessage.error(t('spacesModule.fields.spaces.category.validation.requiredForZone'));
			return false;
		}
	}

	return true;
};

const handleNext = (): void => {
	if (currentStep.value === 0) {
		// Validate that all zones have categories
		if (!validateSpaces()) {
			return;
		}
		// Create draft spaces when moving to step 2 (devices assignment)
		createDraftSpacesFromProposals();
	}
	nextStep();
};

const STEP_COUNT = 4;

const shellSteps = computed<WizardShellStep[]>((): WizardShellStep[] => [
	{ id: 'step-0', label: t('spacesModule.wizard.steps.spaces.title') },
	{ id: 'step-1', label: t('spacesModule.wizard.steps.displays.title') },
	{ id: 'step-2', label: t('spacesModule.wizard.steps.devices.title') },
	{ id: 'step-3', label: t('spacesModule.wizard.steps.summary.title') },
]);

// The footer's Next, and Finish on the last step
const onNext = (): void => {
	if (currentStep.value === STEP_COUNT - 1) {
		void handleFinish();
	} else {
		handleNext();
	}
};

const handleCancel = (): void => {
	if (replaceOnLeave.value) {
		router.replace({ name: RouteNames.SPACES });
	} else {
		router.push({ name: RouteNames.SPACES });
	}
};

const handleFinish = async (): Promise<void> => {
	try {
		// First, create spaces from proposals and custom spaces
		await createSpacesFromProposals();

		// Then, apply device, display, and zone assignments
		const result = await applyAssignments();

		flashMessage.success(
			t('spacesModule.wizard.messages.completed', {
				devices: result.devicesAssigned,
				displays: result.displaysAssigned,
				zones: result.zonesAssigned,
			})
		);
		if (replaceOnLeave.value) {
			router.replace({ name: RouteNames.SPACES });
		} else {
			router.push({ name: RouteNames.SPACES });
		}
	} catch {
		flashMessage.error(t('spacesModule.messages.saveError'));
	}
};
</script>
