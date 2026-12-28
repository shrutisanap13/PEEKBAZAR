/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastContainer } from './components/ToastContainer';
import { CatalogScreen } from './screens/CatalogScreen';
import { SearchResultsScreen } from './screens/SearchResultsScreen';
import { PublishProduceScreen } from './screens/PublishProduceScreen';
import { FarmerDashboardScreen } from './screens/FarmerDashboardScreen';
import { SavedListingsScreen } from './screens/SavedListingsScreen';
import { ChatNegotiationScreen } from './screens/ChatNegotiationScreen';
import { BuyerProfileScreen } from './screens/BuyerProfileScreen';
import { OrderDetailsScreen } from './screens/OrderDetailsScreen';
import { UpiPaymentScreen } from './screens/UpiPaymentScreen';
import { SchemeEligibilityScreen } from './screens/SchemeEligibilityScreen';
import { SchemeApplicationScreen } from './screens/SchemeApplicationScreen';
import { SchemeSuccessScreen } from './screens/SchemeSuccessScreen';
import { AdminDashboardScreen } from './screens/AdminDashboardScreen';
import { LoginOtpScreen } from './screens/LoginOtpScreen';

const ScreenRouter: React.FC = () => {
  const { screen } = useApp();

  switch (screen) {
    case 'catalog':
      return <CatalogScreen />;
    case 'search':
      return <SearchResultsScreen />;
    case 'publish':
      return <PublishProduceScreen />;
    case 'seller':
      return <FarmerDashboardScreen />;
    case 'saved':
      return <SavedListingsScreen />;
    case 'chat':
      return <ChatNegotiationScreen />;
    case 'profile':
      return <BuyerProfileScreen />;
    case 'order-details':
      return <OrderDetailsScreen showLiveTransport={false} />;
    case 'live-tracking':
      return <OrderDetailsScreen showLiveTransport={true} />;
    case 'upi-payment':
      return <UpiPaymentScreen />;
    case 'scheme-checker':
      return <SchemeEligibilityScreen />;
    case 'scheme-apply':
      return <SchemeApplicationScreen />;
    case 'scheme-success':
      return <SchemeSuccessScreen />;
    case 'admin':
      return <AdminDashboardScreen />;
    case 'login':
      return <LoginOtpScreen />;
    default:
      return <CatalogScreen />;
  }
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell>
          <ScreenRouter />
        </AppShell>
        <ToastContainer />
      </AppProvider>
    </ErrorBoundary>
  );
}
