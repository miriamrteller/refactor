import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

// functions
import { IUserRepository, UserRepository } from 'src/user/user.repository';
import {
  CollectionTaskRepository,
  ICollectionTaskRepository,
} from './repositories/collection.task.repository';
import {
  CollectionHistoryRepository,
  ICollectionHistoryRepository,
  ICollectionTaskChangeEscalationDTO,
  ICollectionTaskPostponeDTO,
} from './repositories/collection.history.repository';

// types
import { IUser, ECollectionHistoryType } from '@zunta/configurations';

@Injectable()
export class CollectionTaskFlowService {
  constructor(
    @InjectRepository(UserRepository) private userRepository: IUserRepository,
    @InjectRepository(CollectionTaskRepository)
    private collectionTaskRepository: ICollectionTaskRepository,
    @InjectRepository(CollectionHistoryRepository)
    private collectionHistoryRepository: ICollectionHistoryRepository,
  ) {}

  // function from line 188
  async changeCollectionTaskAssignedUser(
    collectionTaskId: number,
    assignedUserId: number,
    facilityId: number,
    residentId: number,
    currentUserId: number,
  ): Promise<void> {
    const user: IUser = await this.userRepository.findById(currentUserId);
    const userNew: IUser = await this.userRepository.findById(assignedUserId);
    await this.collectionTaskRepository.updateCollectionTask(collectionTaskId, {
      assignedUser: assignedUserId,
    });
    if (facilityId && residentId) {
      await this.collectionHistoryRepository.createHistory({
        eventType: 'User assignment change',
        eventDetail: `Assigned user was changed to ${userNew.firstName ?? ''}
  ${userNew.lastName ?? ''}`,
        type: ECollectionHistoryType.COLLECTION,
        user: user.id,
        resident: residentId,
        facility: facilityId,
      });
    }
  }

  // function from line 229
  async changeResidentEscalation(
    userData: { fullName: string; id: number },
    residentId: number,
    data: ICollectionTaskChangeEscalationDTO,
    currentUser: number,
  ) {
    await this.collectionTaskRepository.inactivateResidentTasks(residentId);
    const taskDate: Date = new Date();
    await this.collectionTaskRepository.createTask({
      resident: residentId,
      facility: data.facility,
      assignedUser: data.assignedUser,
      taskDate,
      noteFrom: userData.fullName,
      noteTime: new Date(),
      note: `${userData.fullName} ${
        data.isEscalated ? 'Escalate' : 'Deescalate'
      }. Comment: ${data.note}`,
      isEscalated: data.isEscalated,
    });

    await this.collectionHistoryRepository.createHistory({
      eventType: `${data.isEscalated ? 'Escalate' : 'Deescalate'} Resident`,
      eventDetail: `${userData.fullName} ${
        data.isEscalated ? 'Escalate' : 'Deescalate'
      }.`,
      note: data.note,
      type: ECollectionHistoryType.COLLECTION,
      user: currentUser,
      resident: residentId,
      facility: data.facility,
    });

    return await this.collectionTaskRepository.getResidentActiveTask(
      residentId,
      ['assignedUser'],
    );
  }

  // line 261
  async postponeCollection(
    userData: { fullName: string; id: number },
    residentId: number,
    data: ICollectionTaskPostponeDTO,
  ) {
    await this.collectionTaskRepository.inactivateResidentTasks(residentId);
    await this.collectionTaskRepository.createTask({
      ...data,
      resident: residentId,
      facility: data.facility,
      assignedUser: data.assignedUser,
      noteFrom: userData.fullName,
      noteTime: new Date(),
      note: `This case is postponed until ${new Date(
        data.taskDate,
      ).toLocaleDateString('en-US', {
        timeZone: 'America/New_York',
      })} with note: ${data.note}`,
      isEscalated: false,
    });

    await this.collectionHistoryRepository.createHistory({
      eventType: `Postpone Resident`,
      eventDetail: `This case is postponed until ${new Date(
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
