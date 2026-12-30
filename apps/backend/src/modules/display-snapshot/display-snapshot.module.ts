import { Module } from '@nestjs/common';

import { DashboardModule } from '../dashboard/dashboard.module';
import { DevicesModule } from '../devices/devices.module';
import { EnergyModule } from '../energy/energy.module';
import { SecurityModule } from '../security/security.module';
import { WeatherModule } from '../weather/weather.module';

import { DisplaySnapshotController } from './controllers/display-snapshot.controller';
import { DisplaySnapshotService } from './services/display-snapshot.service';
import { SnapshotContentService } from './services/snapshot-content.service';
import { SnapshotSystemService } from './services/snapshot-system.service';

// Dashboard imports Displays to resolve assignments. Compose the read above both modules.
@Module({
	imports: [DashboardModule, DevicesModule, SecurityModule, EnergyModule, WeatherModule],
	controllers: [DisplaySnapshotController],
	providers: [DisplaySnapshotService, SnapshotContentService, SnapshotSystemService],
})
export class DisplaySnapshotModule {}
