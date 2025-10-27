import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { groupBy } from 'lodash';

// functions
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
  IFacility,
  ICollectionFlow,
  ICollectionFlowDTO,
  ICollectionFlowAction,
  ICollectionFlowOnRule,
  ECollectionFlowActions,
} from '@zunta/configurations';

@Injectable()
export class CollectionGeneralFlowService {
  constructor(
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

  // line 402
  async getAllCollectionFlows(chainId: number): Promise<ICollectionFlow[]> {
    const facilities: IFacility[] =
      await this.facilityRepository.getChainFacilities(chainId);
    return await this.collectionFlowRepository.getFacilitiesFlows(
      facilities.map((facility: IFacility) => facility.id),
    );
  }

  // line 514
  async getCollectionFlowData(
    collectionFlowId: number,
  ): Promise<ICollectionFlowDTO> {
    const collectionFlow = await this.collectionFlowRepository.getFlowById(
      collectionFlowId,
    );
    const rules = await this.collectionFlowOnRuleRepository.getFlowRules(
      collectionFlowId,
    );
    const flowActions =
      await this.collectionFlowActionRepository.getRulesActions(
        rules.map((rule: ICollectionFlowOnRule) => rule.id),
      );
    const flowActionsGroupByRule: { [k: string]: ICollectionFlowAction[] } =
      groupBy(flowActions, 'collectionFlowOnRule');
    const flows = rules.map((rule: ICollectionFlowOnRule) => ({
      actions: flowActionsGroupByRule[rule.id] || [],
      timeframe: rule.timeframe,
      flowAction: rule.flowActionType,
    }));
    const payerTypes =
      await this.payerTypeRepository.getCollectionFlowPayerTypes(
        collectionFlowId,
      );
    return {
      flows,
      collectionFlowName: collectionFlow.flowName,
      collectionFlowAmount: collectionFlow.collectionFlowAmount,
      payerTypes,
    };
  }

  // line 745
  private async getCollectionFlowRules(flowId: number) {
    const rules: ICollectionFlowOnRule[] = sortBy(
      await this.collectionFlowOnRuleRepository.getFlowRules(flowId),
      (rule: ICollectionFlowOnRule) => -rule.timeframe,
    );
    const changeStatusToDelinquentRule: ICollectionFlowOnRule = rules.find(
      (rule: ICollectionFlowOnRule) =>
        rule.flowActionType ===
        ECollectionFlowActions.CHANGE_STATUS_TO_DELINQUENT,
    );
    const changeStatusToDueRule: ICollectionFlowOnRule = rules.find(
      (rule: ICollectionFlowOnRule) =>
        rule.flowActionType === ECollectionFlowActions.CHANGE_STATUS_TO_DUE,
    );
    const changeStatusToOverDueRule: ICollectionFlowOnRule = rules.find(
      (rule: ICollectionFlowOnRule) =>
        rule.flowActionType === ECollectionFlowActions.CHANGE_STATUS_TO_OVERDUE,
    );
    const addToCollectionRule: ICollectionFlowOnRule = rules.find(
      (rule: ICollectionFlowOnRule) =>
        rule.flowActionType === ECollectionFlowActions.ADD_TO_COLLECTION,
    );
    const changeStatusToWrittenOff: ICollectionFlowOnRule = rules.find(
      (rule: ICollectionFlowOnRule) =>
        rule.flowActionType ===
        ECollectionFlowActions.CHANGE_STATUS_TO_WRITTEN_OFF,
    );
    const changeStatusToWrittenOffCC: ICollectionFlowOnRule = rules.find(
      (rule: ICollectionFlowOnRule) =>
        rule.flowActionType ===
        ECollectionFlowActions.CHANGE_STATUS_TO_WRITTEN_OFF_AND_CEASE_COLLECTIONS,
    );
    return {
      rules,
      changeStatusToDelinquentRule,
      changeStatusToDueRule,
      changeStatusToOverDueRule,
      addToCollectionRule,
      changeStatusToWrittenOff,
      changeStatusToWrittenOffCC,
    };
  }
}
