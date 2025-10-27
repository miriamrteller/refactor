import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

// functions
import {
  CollectionHistoryRepository,
  ICollectionHistoryRepository,
} from './repositories/collection.history.repository';
import {
  CollectionTaskRepository,
  ICollectionTaskRepository,
} from './repositories/collection.task.repository';
import {
  FacilityCollectionSettingsRepository,
  IFacilityCollectionSettingsRepository,
} from 'src/facility/facility.collection.settings.repository';

// types
import {
  ICollectionTaskSendMailDTO,
  ICollectionTask,
  IFacilityCollectionSettings,
  ECollectionHistoryType,
  ICollectionTaskCalledResidentDTO,
} from '@zunta/configurations';

@Injectable()
export class CollectionActionsFlowService {
  constructor(
    @InjectRepository(CollectionTaskRepository)
    private collectionTaskRepository: ICollectionTaskRepository,
    @InjectRepository(FacilityCollectionSettingsRepository)
    private facilityCollectionSettingsRepository: IFacilityCollectionSettingsRepository,
    @InjectRepository(CollectionHistoryRepository)
    private collectionHistoryRepository: ICollectionHistoryRepository,
  ) {}

  // function from line 294
  async takeActionSendMail(
    userData: { fullName: string; id: number },
    residentId: number,
    data: ICollectionTaskSendMailDTO,
  ): Promise<ICollectionTask> {
    await this.collectionTaskRepository.inactivateResidentTasks(residentId);
    const facilityCollectionSettings: IFacilityCollectionSettings =
      await this.facilityCollectionSettingsRepository.getFacilityCollectionSettings(
        data.facility,
      );
    const taskDate: Date = new Date(
      Date.now() +
        (facilityCollectionSettings
          ? facilityCollectionSettings.attemptContactResidentEvery || 1
          : 1) *
          24 *
          60 *
          60 *
          1000,
    );
    await this.collectionTaskRepository.createTask({
      resident: residentId,
      facility: data.facility,
      assignedUser: data.assignedUser,
      taskDate,
      contactToCall: data.residentContact,
      noteFrom: userData.fullName,
      noteTime: new Date(),
      note: `${userData.fullName} Send Mail.`,
      isEscalated: false,
    });
    1;
    await this.collectionHistoryRepository.createHistory({
      eventType: `Send Mail`,
      eventDetail: `${userData.fullName} Send Mail.`,
      user: userData.id,
      type: ECollectionHistoryType.COLLECTION,
      resident: residentId,
      facility: data.facility,
    });

    return await this.collectionTaskRepository.getResidentActiveTask(
      residentId,
      ['assignedUser'],
    );
  }

  // line 328
  async residentCalled(
    userData: { fullName: string; id: number },
    residentId: number,
    data: ICollectionTaskCalledResidentDTO,
  ): Promise<ICollectionTask> {
    await this.collectionTaskRepository.inactivateResidentTasks(residentId);
    const facilityCollectionSettings: IFacilityCollectionSettings =
      await this.facilityCollectionSettingsRepository.getFacilityCollectionSettings(
        data.facility,
      );
    const taskDate: Date = new Date(
      Date.now() +
        (facilityCollectionSettings
          ? facilityCollectionSettings.attemptContactResidentEvery || 1
          : 1) *
          2 *
          0 *
          0 *
          1000,
    );
    await this.collectionTaskRepository.createTask({
      resident: residentId,
      facility: data.facility,
      assignedUser: data.assignedUser,
      taskDate,
      noteFrom: userData.fullName,
      noteTime: new Date(),
      note: `${userData.fullName} ${data.callAction}. Comment: ${data.note}`,
      isEscalated: false,
    });
    1;
    await this.collectionHistoryRepository.createHistory({
      eventType: `${data.callAction}`,
      eventDetail: `${data.callAction}.`,
      note: data.note,
      type: ECollectionHistoryType.COLLECTION,
      user: userData.id,
      resident: residentId,
      facility: data.facility,
    });
    1;
    return await this.collectionTaskRepository.getResidentActiveTask(
      residentId,
      ['assignedUser'],
    );
  }

  // line 366
  async scheduleCall(
    userData: { fullName: string; id: number },
    residentId: number,
    data: Partial<ICollectionTask>,
  ): Promise<ICollectionTask> {
    await this.collectionTaskRepository.inactivateResidentTasks(residentId);
    await this.collectionTaskRepository.createTask({
      ...data,
      resident: residentId,
      noteFrom: userData.fullName,
      noteTime: new Date(),
      note: `A follow up call is scheduled for ${new Date(
        data.taskDate,
      ).toLocaleDateString('en-US', {
        timeZone: 'America/New_York',
      })}. Comment: ${data.note}`,
      isEscalated: false,
    });

    await this.collectionHistoryRepository.createHistory({
      eventType: 'Scheduled Follow Up',
      eventDetail: `A follow up call is scheduled for ${new Date(
        data.taskDate,
      ).toLocaleDateString('en-US', { timeZone: 'America/New_York' })}.`,
      note: data.note,
      type: ECollectionHistoryType.COLLECTION,
      user: userData.id,
      resident: residentId,
      facility: data.facility,
    });

    return await this.collectionTaskRepository.getResidentActiveTask(
      residentId,
      ['assignedUser'],
    );
  }

  // line
}
