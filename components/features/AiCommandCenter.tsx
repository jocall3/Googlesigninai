```typescript
import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { Type, FunctionDeclaration } from "@google/genai";
import { logError } from '../../services/telemetryService.ts';
import { getInferenceFunction, CommandResponse, FunctionCall } from '../../services/aiService.ts';
import { FEATURE_TAXONOMY } from '../../services/taxonomyService.ts';
import { useGlobalState } from '../../contexts/GlobalStateContext.tsx';
import { CommandLineIcon } from '../icons.tsx';
import { LoadingSpinner, Modal, IconButton, Tooltip } from '../shared/index.tsx';
import { ALL_FEATURE_IDS } from '../../constants.tsx';
import { executeWorkspaceAction, ACTION_REGISTRY } from '../../services/workspaceConnectorService.ts';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { debounce } from 'lodash';
import markdownit from 'markdown-it';
import { nanoid } from 'nanoid';

interface CommandHistoryEntry {
    id: string;
    prompt: string;
    timestamp: number;
    response: CommandResponse | null;
    error: string | null;
    executedCalls: FunctionCall[];
    responseText: string;
}

interface AiSettings {
    model: string;
    temperature: number;
    maxTokens: number;
    topP: number;
    stopSequences: string[];
    stream: boolean;
    useLocalContext: boolean;
    systemPrompt: string;
    frequencyPenalty: number;
    presencePenalty: number;
}

const EXTENDED_ALL_FEATURE_IDS = [
    ...ALL_FEATURE_IDS,
    'codeDiffViewer', 'jsonSchemaGenerator', 'apiEndpointTester', 'workflowDesigner', 'projectDashboard',
    'taskManager', 'codeReviewAssistant', 'documentationGenerator', 'testCaseGenerator', 'databaseSchemaViewer',
    'realtimeLogViewer', 'environmentConfigurator', 'securityScanner', 'performanceMonitor', 'userManagement',
    'billingDashboard', 'notificationSettings', 'integrationsManager', 'dataVisualizationTool', 'reportGenerator',
    'codeFormatter', 'dependencyGrapher', 'codeSearch', 'fileUploader', 'imageEditor', 'audioTranscriber',
    'videoProcessor', 'naturalLanguageProcessor', 'machineLearningStudio', 'cloudResourceViewer',
    'containerOrchestrationManager', 'serverlessFunctionDeployer', 'blockchainExplorer', 'iotDeviceManager',
    'quantumComputingSimulator', 'cybersecurityThreatIntel', 'financialModelingTool', 'scientificCalculator',
    'geometricDesigner', 'medicalImagingAnalyzer', 'genomicSequencingTool', 'astronomyDataExplorer',
    'urbanPlanningSimulator', 'geospatialAnalysis', 'roboticsController', 'augmentedRealityDesigner',
    'virtualRealityEnvironment', 'gameDevelopmentKit', 'socialMediaAnalyzer', 'eCommercePlatformManager',
    'supplyChainOptimizer', 'logisticsRouter', 'customerSupportBot', 'sentimentAnalyzer',
    'marketTrendPredictor', 'legalDocumentReviewer', 'educationalContentCreator', 'languageLearningAssistant',
    'nutritionTracker', 'fitnessPlanner', 'mentalHealthSupport', 'personalFinanceManager',
    'homeAutomationController', 'smartCityDashboard', 'designSystemManager', 'componentLibraryViewer',
    'accessibilityTester', 'internationalizationEditor', 'releaseNotesGenerator', 'roadmapPlanner',
    'userFeedbackAggregator', 'competitorAnalysisTool', 'customerJourneyMapper', 'personaBuilder',
    'growthHackingAssistant', 'salesForecastingTool', 'contractGenerator', 'policyComplianceChecker',
    'riskAssessmentTool', 'auditLogViewer', 'complianceReporting', 'incidentResponsePlanner',
    'disasterRecoverySimulator', 'businessContinuityPlanner', 'crisisCommunicationTool', 'employeeOnboarding',
    'talentAcquisitionTracker', 'performanceReviewSystem', 'benefitsManagement', 'payrollProcessor',
    'expenseTracker', 'travelManagement', 'assetLifecycleManager', 'maintenanceScheduler',
    'fleetManagement', 'inventoryControl', 'warehouseManagement', 'qualityControlInspector',
    'productLifecycleManager', 'innovationLab', 'researchDataAnalyzer', 'patentSearch',
    'copyrightManager', 'trademarkRegistrar', 'legalResearchAssistant', 'disputeResolutionTool',
    'mediationAssistant', 'litigationSupport', 'regulatoryComplianceAdvisor', 'environmentalImpactMonitor',
    'sustainabilityReporting', 'wasteManagementOptimizer', 'energyConsumptionTracker', 'carbonFootprintCalculator',
    'renewableEnergyPlanner', 'resourceAllocationOptimizer', 'supplyChainTraceability', 'ethicalSourcingAuditor',
    'socialImpactAssessor', 'communityEngagementPlatform', 'publicRelationsManager', 'brandReputationMonitor',
    'mediaMonitoring', 'crisisPRSimulator', 'investorRelationsDashboard', 'mergersAcquisitionsPlanner',
    'ventureCapitalMatcher', 'startupIncubatorManager', 'grantApplicationAssistant', 'fundraisingCampaignManager',
    'impactInvestmentTracker', 'philanthropyAdvisor', 'nonProfitCRM', 'volunteerCoordinator',
    'eventPlanner', 'conferenceManager', 'webinarPlatform', 'onlineCourseCreator',
    'certificationManager', 'skillAssessmentTool', 'careerPathAdvisor', 'mentorshipProgramManager',
    'teamCollaborationHub', 'meetingFacilitator', 'brainstormingTool', 'decisionSupportSystem',
    'conflictResolutionAide', 'negotiationAssistant', 'emotionalIntelligenceCoach', 'stressManagementProgram',
    'mindfulnessTrainer', 'sleepTracker', 'dieticianConsultant', 'recipeGenerator',
    'mealPrepPlanner', 'allergyTracker', 'foodWasteReducer', 'personalStylist',
    'wardrobeOrganizer', 'homeDecorDesigner', 'gardenPlanner', 'petCareManager',
    'vehicleMaintenanceTracker', 'travelItineraryPlanner', 'budgetOptimizer', 'debtManagementTool',
    'investmentPortfolioTracker', 'retirementPlanner', 'estatePlanningAssistant', 'taxPreparationAid',
    'insurancePolicyManager', 'loanApplicationHelper', 'creditScoreMonitor', 'financialLiteracyCoach',
    'emergencyPreparednessGuide', 'firstAidAdvisor', 'healthInsuranceNavigator', 'medicalAppointmentScheduler',
    'prescriptionReminder', 'vaccinationTracker', 'diseaseOutbreakMonitor', 'epidemiologyAnalyzer',
    'publicHealthCampaigner', 'patientEngagementPlatform', 'telemedicineCoordinator', 'pharmaceuticalDrugTracker',
    'clinicalTrialManager', 'medicalResearchAssistant', 'veterinaryCareManager', 'agriculturalYieldPredictor',
    'cropHealthMonitor', 'livestockManagement', 'irrigationScheduler', 'farmEquipmentManager',
    'weatherForecaster', 'naturalDisasterPredictor', 'earthquakeEarlyWarning', 'tsunamiAlertSystem',
    'wildfireTracker', 'pollutionMonitor', 'biodiversityTracker', 'ecosystemSimulator',
    'conservationProjectManager', 'wildlifeRehabilitation', 'oceanAcidificationMonitor', 'glacierMeltTracker',
    'spaceDebrisMonitor', 'asteroidTracker', 'exoplanetDatabase', 'spaceMissionPlanner',
    'satelliteImageAnalyzer', 'telescopeController', 'astrophotographyProcessor', 'cosmologySimulator',
    'particlePhysicsExperiment', 'materialsScienceLab', 'nanotechnologyDesigner', 'roboticsSimulator',
    'droneFlightPlanner', 'autonomousVehicleNavigator', 'smartTrafficController', 'publicTransportOptimizer',
    'cityGridSimulator', 'wasteRecyclingOptimizer', 'waterQualityMonitor', 'airQualityMonitor',
    'noisePollutionMapper', 'urbanGreenSpacePlanner', 'historicalArchitecturePreservation', 'culturalEventPromoter',
    'tourismExperienceDesigner', 'museumExhibitPlanner', 'artMarketAnalyzer', 'musicProductionStudio',
    'filmPostProductionSuite', 'gameLevelDesigner', 'esportsTournamentManager', 'virtualEventPlatform',
    'onlineCommunityBuilder', 'digitalRightsManager', 'cybersecurityTrainingPlatform', 'threatIntelligencePlatform',
    'digitalForensicsTool', 'penetrationTestingSuite', 'vulnerabilityManagement', 'securityPolicyEnforcer',
    'privacyImpactAssessor', 'dataRetentionManager', 'encryptionKeyManager', 'identityAccessManagement',
    'singleSignOnConfigurator', 'multiFactorAuthenticationManager', 'certificateAuthority', 'secureBootManager',
    'firmwareUpdateManager', 'hardwareInventoryTracker', 'supplyChainSecurityAuditor', 'devOpsAutomationEngine',
    'siteReliabilityMonitor', 'incidentManagementSystem', 'problemManagementSystem', 'changeManagementSystem',
    'releaseOrchestrator', 'continuousDeliveryPipeline', 'artifactRepository', 'secretsManagement',
    'configurationManagement', 'orchestrationEngine', 'microservicesDashboard', 'apiGatewayManager',
    'serviceMeshConfigurator', 'eventBroker', 'messageQueueManager', 'dataStreamProcessor',
    'etlPipelineDesigner', 'dataGovernanceTool', 'dataCatalog', 'masterDataManagement',
    'dataQualityAnalyzer', 'metadataManager', 'dataLineageTracker', 'dataMigrationTool',
    'bigDataAnalyticsPlatform', 'dataLakeManager', 'dataWarehouseBuilder', 'businessIntelligenceDashboard',
    'predictiveAnalyticsEngine', 'prescriptiveAnalyticsEngine', 'dataMiningTool', 'featureStore',
    'modelDeploymentPlatform', 'modelMonitoring', 'explainableAI', 'responsibleAIGovernance',
    'machineLearningOperations', 'deepLearningFramework', 'reinforcementLearningSimulator', 'neuralNetworkDesigner',
    'computerVisionToolkit', 'naturalLanguageUnderstanding', 'speechRecognitionEngine', 'textToSpeechSynthesizer',
    'conversationalAIAgent', 'knowledgeGraphBuilder', 'ontologyEditor', 'semanticSearchEngine',
    'recommendationEngine', 'personalizationPlatform', 'intelligentAutomation', 'roboticProcessAutomation',
    'virtualAssistantBuilder', 'chatbotDevelopmentKit', 'aiMarketplace', 'aiEthicsReviewer',
    'aiBiasDetection', 'fairnessMetricsAnalyzer', 'privacyPreservingAI', 'federatedLearningPlatform',
    'differentialPrivacyToolkit', 'zeroKnowledgeProofGenerator', 'homomorphicEncryptionLibrary', 'secureMultiPartyComputation',
    'quantumCryptographyManager', 'postQuantumCryptography', 'bioinformaticsSequenceAnalyzer', 'proteomicsDataProcessor',
    'metabolomicsDataAnalyzer', 'genomicVariantCaller', 'rnaSequencingAnalyzer', 'epigenomicsDataBrowser',
    'molecularDynamicsSimulator', 'proteinStructurePredictor', 'drugDiscoveryPlatform', 'clinicalDecisionSupport',
    'medicalResearchDatabase', 'patientMonitoringSystem', 'healthRecordAggregator', 'genomicMedicinePlatform',
    'personalizedTherapyDesigner', 'digitalTwinHealthcare', 'surgicalRobotController', 'medicalDeviceManager',
    'biometricSecuritySystem', 'facialRecognitionAccess', 'voiceAuthenticationSystem', 'fingerprintScannerIntegration',
    'irisScanManager', 'gaitAnalysisSystem', 'emotionDetectionAI', 'lieDetectionSystem',
    'behavioralAnalyticsPlatform', 'anomalyDetectionSystem', 'fraudDetectionEngine', 'antiMoneyLaunderingSystem',
    'riskScoringEngine', 'creditUnderwritingAI', 'financialComplianceMonitor', 'algorithmicTradingPlatform',
    'portfolioOptimizer', 'wealthManagementAdvisor', 'financialRoboAdvisor', 'insuranceClaimProcessor',
    'actuarialModelingTool', 'reinsuranceManagement', 'pensionFundAdministrator', 'investmentBankingTool',
    'corporateFinanceAdvisor', 'mergerAcquisitionSynergyAnalyzer', 'dueDiligencePlatform', 'valuationModeler',
    'capitalMarketsTradingPlatform', 'fixedIncomeAnalytics', 'equityResearchPlatform', 'commodityTradingSystem',
    'foreignExchangeTrader', 'cryptocurrencyExchangePlatform', 'defiLendingPlatform', 'nftMarketplaceManager',
    'digitalAssetWallet', 'tokenizationPlatform', 'blockchainSupplyChain', 'smartContractAuditor',
    'decentralizedIdentityManager', 'votingSystemBlockchain', 'tokenomicsDesigner', 'daoGovernancePlatform',
    'web3DevelopmentKit', 'metaverse