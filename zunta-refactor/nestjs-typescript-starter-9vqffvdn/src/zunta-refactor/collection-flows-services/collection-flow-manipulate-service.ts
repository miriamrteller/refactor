import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import {
  runCollectionFlow,
  sendWorkersRequest,
} from '../helpers/cloudFunctions';

// functions
import {
  CollectionHistoryRepository,
  ICollectionHistoryRepository,
} from './repositories/collection.history.repository';
import {
  CollectionTaskRepository,
  ICollectionTaskRepository,
} from './repositories/collection.task.repository';
import { IUserRepository, UserRepository } from 'src/user/user.repository';
import {
  IResidentRepository,
  ResidentRepository,
} from 'src/resident/repositories/resident.repository';
import {
  CollectionFlowRepository,
  ICollectionFlowRepository,
} from './repositories/collection-flow.repository';
import {
  CollectionFlowOnRuleRepository,
  ICollectionFlowOnRuleRespository,
} from './repositories/collection-flow.onrule.repository';
import {
  CollectionFlowActionRepository,
  ICollectionFlowActionRepository,
} from './repositories/collection-flow.action.repository';
import {
  FacilityRepository,
  IFacilityRepository,
} from 'src/facility/facility.repository';
import {
  IPayerTypeRepository,
  PayerTypeRepository,
} from 'src/facility/payer/payer.repository';

// types
import {
  ECollectionHistoryType,
  ICollectionHistory,
  IResident,
  IUser,
  ICollectionTaskPostponeDTO,
  IFacility,
  ICollectionFlow,
  ICollectionFlowDTO,
  EFunctionsActions,
  ICollectionFlowAction,
  COLLECTION_FLOW_STATUS,
  ICollectionFlowOnRule,
  IPayerType,
} from '@zunta/configurations';

@Injectable()
export class CollectionGeneralFlowService {
  constructor(
    @InjectRepository(UserRepository) private userRepository: IUserRepository,
    @InjectRepository(ResidentRepository)
    private residentRepository: IResidentRepository,
    @InjectRepository(CollectionHistoryRepository)
    private collectionHistoryRepository: ICollectionHistoryRepository,
    @InjectRepository(CollectionTaskRepository)
    private collectionTaskRepository: ICollectionTaskRepository,
    @InjectRepository(CollectionFlowRepository)
    private collectionFlowRepository: ICollectionFlowRepository,
    @InjectRepository(FacilityRepository)
    private facilityRepository: IFacilityRepository,
    @InjectRepository(PayerTypeRepository)
    private payerTypeRepository: IPayerTypeRepository,
    @InjectRepository(CollectionFlowOnRuleRepository)
    private collectionFlowOnRuleRepository: ICollectionFlowOnRuleRespository,
    @InjectRepository(CollectionFlowActionRepository)
    private collectionFlowActionRepository: ICollectionFlowActionRepository,
  ) {}

  // function from line 209
  async addManualHistoryNote(
    residentId: number,
    userId: number,
    note: string,

    type?: ECollectionHistoryType,
  ): Promise<ICollectionHistory> {
    const user: IUser = await this.userRepository.findById(userId);
    const resident: IResident = await this.residentRepository.findResidentById(
      residentId,
    );
    const collectionHistory: ICollectionHistory =
      await this.collectionHistoryRepository.createHistory({
        eventType: `Note`,
        eventDetail: `${user.firstName} ${user.lastName} added Note.`,
        note,
        type: type ? type : ECollectionHistoryType.MANUAL,
        user: user.id,
        resident: residentId,
        facility: resident.facility,
      });
    collectionHistory.user = user;
    return collectionHistory;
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

  // line 719 Changing the name so it's differnt from an imported func
  async runFacilityCollectionFlow(flow: any) {
    const params = {
      action: EFunctionsActions.RUN_COLLECTION_FLOW,
      facilityId: flow.facility,
    };
    await sendWorkersRequest({ params });
    return;
  }

  // line 410
  async deleteCollectionFlow(collectionFlowId: number) {
    const flow = await this.collectionFlowRepository.getFlowById(
      collectionFlowId,
    );
    const facilityId = flow.facility as number;
    await this.payerTypeRepository.resetCollectionFlow(collectionFlowId);
    await this.collectionFlowRepository.deleteCollectionFlow(collectionFlowId);
    const facilityCollectionFlowsData =
      await this.collectionFlowRepository.getFacilityFlows(facilityId, {});
    if (facilityCollectionFlowsData.total) {
      // If facility has another flow tasks will be removed after next run
      await this.runFacilityCollectionFlow({ facility: facilityId });
    } else {
      await this.collectionTaskRepository.removeTasksByFacility(facilityId);
    }
  }

  // line426
  async updateCollectionFlow(
    collectionFlowId: number,
    collectionFlowDTO: ICollectionFlowDTO,
  ): Promise<void> {
    const { flows, collectionFlowName, payerTypes, collectionFlowAmount } =
      collectionFlowDTO;
    const flow = await this.collectionFlowRepository.getFlowById(
      collectionFlowId,
    );
    const flowUpdate: Partial<ICollectionFlow> = {
      flowName: collectionFlowName,
      collectionFlowAmount: collectionFlowAmount || 0,
    };
    if (flow.status === COLLECTION_FLOW_STATUS.UPDATING) {
      flowUpdate.status = COLLECTION_FLOW_STATUS.REPEAT;
    }

    await this.collectionFlowRepository.updateFlow(
      collectionFlowId,
      flowUpdate,
    );
    await this.payerTypeRepository.resetCollectionFlow(collectionFlowId);
    payerTypes.forEach((payerType: IPayerType) => {
      payerType.collectionFlow = collectionFlowId;
    });
    await this.payerTypeRepository.savePayerTypes(payerTypes);
    const existingRules: ICollectionFlowOnRule[] =
      await this.collectionFlowOnRuleRepository.getFlowRules(collectionFlowId);
    await this.collectionFlowOnRuleRepository.deleteFlowRules(collectionFlowId);
    await this.collectionFlowActionRepository.deleteRuleActions(
      existingRules.map((rule: ICollectionFlowOnRule) => rule.id),
    );
    for (const flow of flows) {
      const ruleData: Partial<ICollectionFlowOnRule> = {
        flowActionType: flow.flowAction,
        collectionFlow: collectionFlowId,
        timeframe: flow.timeframe,
      };
      const rule: ICollectionFlowOnRule =
        await this.collectionFlowOnRuleRepository.saveRule(ruleData);
      await this.collectionFlowActionRepository.saveActions(
        flow.actions.map(
          (action: Partial<ICollectionFlowAction>, index: number) => ({
            order: index + 1,
            template: action.template,
            collectionFlowOnRule: rule.id,
          }),
        ),
      );
    }

    runCollectionFlow(flow.facility as number);
  }

  // line 476
  async createNewCollectionFlow(
    facilityId: number,
    collectionFlowDTO: ICollectionFlowDTO,
  ): Promise<ICollectionFlow> {
    const { flows, collectionFlowName, collectionFlowAmount, payerTypes } =
      collectionFlowDTO;

    const collectionFlow = await this.collectionFlowRepository.saveFlow({
      facility: facilityId,
      flowName: collectionFlowName,
      collectionFlowAmount: collectionFlowAmount || 0,
    });
    for (const flow of flows) {
      const ruleData: Partial<ICollectionFlowOnRule> = {
        flowActionType: flow.flowAction,
        collectionFlow: collectionFlow.id,
        timeframe: flow.timeframe,
      };
      const rule: ICollectionFlowOnRule =
        await this.collectionFlowOnRuleRepository.saveRule(ruleData);
      await this.collectionFlowActionRepository.saveActions(
        flow.actions.map(
          (action: Partial<ICollectionFlowAction>, index: number) => ({
            order: index + 1,
            template: action.template,
            collectionFlowOnRule: rule.id,
          }),
        ),
      );
    }
    payerTypes.forEach((payerType: IPayerType) => {
      payerType.collectionFlow = collectionFlow.id;
    });
    await this.payerTypeRepository.savePayerTypes(payerTypes);
    this.runFacilityCollectionFlow(collectionFlow);
    return collectionFlow;
  }

  // line 789

  async setExcludeFromCollection(
    resident: IResident,
    inCollections: boolean = false,
  ) {
    await this.residentRepository.updateResident(resident.id, {
      inCollections,
    });
    await this.collectionTaskRepository.inactivateResidentTasks(resident.id);
    await this.collectionHistoryRepository.createHistory({
      facility: resident.facility as number,
      resident,
      type: ECollectionHistoryType.COLLECTION,
      eventType: 'Removed from Collection',
      eventDetail: `Resident was removed from collections by the system`,
    });
  }
}
