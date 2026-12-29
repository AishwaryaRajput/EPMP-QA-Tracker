import { lazy } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AppLayout } from './features/AppLayout'
import { HomePage } from './features/home/HomePage'

/** A page loaded only when it is first opened (keeps the first download small). */
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) => lazy(() => load().then((m) => ({ default: m[name] })))
const ActivityUpdatePage = page(() => import('./features/activityupdate/ActivityUpdatePage'), 'ActivityUpdatePage')
const ActivitiesPage = page(() => import('./features/activities/ActivitiesPage'), 'ActivitiesPage')
const BuilderWizard = page(() => import('./features/builder/BuilderWizard'), 'BuilderWizard')
const StudioPage = page(() => import('./features/studio/StudioPage'), 'StudioPage')
const ModelsPage = page(() => import('./features/models/ModelsPage'), 'ModelsPage')
const SectionTemplatePage = page(() => import('./features/templates/SectionTemplatePage'), 'SectionTemplatePage')
const SettingsPage = page(() => import('./features/settings/SettingsPage'), 'SettingsPage')
const PicsPage = page(() => import('./features/pics/PicsPage'), 'PicsPage')
const PartsPage = page(() => import('./features/parts/PartsPage'), 'PartsPage')
const ManpowerPage = page(() => import('./features/manpower/ManpowerPage'), 'ManpowerPage')
const ExceptionsPage = page(() => import('./features/exceptions/ExceptionsPage'), 'ExceptionsPage')
const HistoryTransferPage = page(() => import('./features/historytransfer/HistoryTransferPage'), 'HistoryTransferPage')
const PartWorkspacePage = page(() => import('./features/partworkspace/PartWorkspacePage'), 'PartWorkspacePage')
const BulkEntryPage = page(() => import('./features/partworkspace/BulkEntryPage'), 'BulkEntryPage')
const LessonsPage = page(() => import('./features/lessons/LessonsPage'), 'LessonsPage')
const AuditLogPage = page(() => import('./features/audit/AuditLogPage'), 'AuditLogPage')
const WbsPage = page(() => import('./features/wbs/WbsPage'), 'WbsPage')
const DependenciesPage = page(() => import('./features/dependencies/DependenciesPage'), 'DependenciesPage')
const GovernancePage = page(() => import('./features/governance/GovernancePage'), 'GovernancePage')
const ProjectsPage = page(() => import('./features/projects/ProjectsPage'), 'ProjectsPage')
const InitiateProjectPage = page(() => import('./features/projects/InitiateProjectPage'), 'InitiateProjectPage')
const ProjectDetailsPage = page(() => import('./features/projects/ProjectDetailsPage'), 'ProjectDetailsPage')
const ArchetypeDetailsPage = page(() => import('./features/governance/ArchetypeDetailsPage'), 'ArchetypeDetailsPage')
const WorkspacePage = page(() => import('./features/workspace/WorkspacePage'), 'WorkspacePage')
const ApplicabilityMatrixPage = page(() => import('./features/applicability/ApplicabilityMatrixPage'), 'ApplicabilityMatrixPage')
const MyWorkPage = page(() => import('./features/mywork/MyWorkPage'), 'MyWorkPage')
const VendorPlanningPage = page(() => import('./features/vendorplanning/VendorPlanningPage'), 'VendorPlanningPage')
const UsageReportPage = page(() => import('./features/usage/UsageReportPage'), 'UsageReportPage')
const DataEntryLandingPage = page(() => import('./features/dataentry/DataEntryLandingPage'), 'DataEntryLandingPage')
const MyWorkGridPage = page(() => import('./features/mywork/MyWorkGridPage'), 'MyWorkGridPage')
const DashboardsPage = page(() => import('./features/dashboard/ClientDashboardsPage'), 'ClientDashboardsPage')
function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-[var(--color-muted)]">
      <p className="text-5xl mb-4">404</p>
      <p className="text-lg font-medium">Page not found</p>
    </div>
  )
}

export default function App() {
  return (
    <HashRouter>
      {/* Skip-to-content for keyboard navigation */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[9999] focus:bg-white focus:border focus:border-primary focus:px-3 focus:py-1.5 focus:rounded focus:text-sm focus:font-medium focus:text-primary focus:shadow"
      >
        Skip to main content
      </a>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path="data-entry" element={<DataEntryLandingPage />} />
          <Route path="activity-update" element={<ActivityUpdatePage />} />
          <Route path="vendor-planning" element={<VendorPlanningPage />} />
          <Route path="usage" element={<UsageReportPage />} />
          <Route path="mywork" element={<MyWorkPage />} />
          <Route path="mywork/:activityId/:milestoneId" element={<MyWorkGridPage />} />
          <Route path="part-workspace" element={<PartWorkspacePage />} />
          <Route path="bulk-entry" element={<BulkEntryPage />} />
          <Route path="activities" element={<ActivitiesPage />} />
          <Route path="activities/:id" element={<WorkspacePage />} />
          <Route path="builder" element={<Navigate to="/governance?tab=builder" replace />} />
          <Route path="builder/:id" element={<BuilderWizard />} />
          <Route path="studio" element={<StudioPage />} />
          <Route path="studio/a/:id" element={<StudioPage />} />
          <Route path="studio/d/:draftId" element={<StudioPage />} />
          <Route path="dashboards" element={<DashboardsPage />} />
          <Route path="models" element={<ModelsPage />} />
          <Route path="template" element={<SectionTemplatePage />} />
          <Route path="pics" element={<PicsPage />} />
          <Route path="parts" element={<PartsPage />} />
          <Route path="manpower" element={<ManpowerPage />} />
          <Route path="exceptions" element={<ExceptionsPage />} />
          <Route path="history-transfer" element={<HistoryTransferPage />} />
          <Route path="deviations" element={<Navigate to="/exceptions?tab=deviations" replace />} />
          <Route path="lessons" element={<LessonsPage />} />
          <Route path="audit" element={<AuditLogPage />} />
          <Route path="intake" element={<Navigate to="/parts" replace />} />
          <Route path="wbs" element={<WbsPage />} />
          <Route path="dependencies" element={<DependenciesPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/new" element={<InitiateProjectPage />} />
          <Route path="projects/:no" element={<ProjectDetailsPage />} />
          <Route path="governance" element={<GovernancePage />} />
          <Route path="governance/:id" element={<ArchetypeDetailsPage />} />
          <Route path="applicability" element={<ApplicabilityMatrixPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
