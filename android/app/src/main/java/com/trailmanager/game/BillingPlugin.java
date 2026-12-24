package com.trailmanager.game;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;

/**
 * Google Play Billing (owner request, 24 December 2026): the packs Reward Freedom and Trail
 * Supporter, one-time products in Play Console. The app only shows the products and buys them; the
 * server (career-ops) asks Google whether each purchase is real, gives the pack and acknowledges it.
 * Each purchase carries the player's tag (a hash of their account id), so the server knows it is
 * theirs. Shell 11.
 */
@CapacitorPlugin(name = "Billing")
public class BillingPlugin extends Plugin implements PurchasesUpdatedListener {

    private BillingClient client;
    /** The buy() call waiting for Google's answer. */
    private PluginCall buying;

    @Override
    public void load() {
        client = BillingClient.newBuilder(getContext())
            .setListener(this)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .build();
    }

    /** Runs `then` once connected to Google Play, or rejects the call. */
    private void connected(PluginCall call, Runnable then) {
        if (client.isReady()) {
            then.run();
            return;
        }
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) {
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) then.run();
                else call.reject("Google Play Billing is not available: " + result.getDebugMessage(), "unavailable");
            }

            @Override
            public void onBillingServiceDisconnected() {
                // The next call connects again.
            }
        });
    }

    private QueryProductDetailsParams detailsParams(List<String> ids) {
        List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        for (String id : ids) {
            products.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(BillingClient.ProductType.INAPP).build());
        }
        return QueryProductDetailsParams.newBuilder().setProductList(products).build();
    }

    private static List<String> ids(PluginCall call) {
        List<String> ids = new ArrayList<>();
        JSArray array = call.getArray("productIds");
        if (array == null) return ids;
        try {
            ids.addAll(array.<String>toList());
        } catch (JSONException ignored) {
            // No ids: nothing to show.
        }
        return ids;
    }

    /** The products with their price in the player's currency, as Google Play shows it. */
    @PluginMethod
    public void products(PluginCall call) {
        List<String> ids = ids(call);
        connected(call, () -> client.queryProductDetailsAsync(detailsParams(ids), (result, details) -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                call.reject(result.getDebugMessage(), "unavailable");
                return;
            }
            JSArray list = new JSArray();
            for (ProductDetails product : details.getProductDetailsList()) {
                ProductDetails.OneTimePurchaseOfferDetails offer = product.getOneTimePurchaseOfferDetails();
                JSObject item = new JSObject();
                item.put("productId", product.getProductId());
                item.put("price", offer == null ? "" : offer.getFormattedPrice());
                list.put(item);
            }
            JSObject answer = new JSObject();
            answer.put("products", list);
            call.resolve(answer);
        }));
    }

    /** Opens Google Play's purchase sheet; answers the purchase, or rejects as cancelled. */
    @PluginMethod
    public void buy(PluginCall call) {
        String productId = call.getString("productId", "");
        String accountTag = call.getString("accountTag", "");
        if (buying != null) {
            call.reject("A purchase is already open.", "busy");
            return;
        }
        List<String> one = new ArrayList<>();
        one.add(productId);
        connected(call, () -> client.queryProductDetailsAsync(detailsParams(one), (result, details) -> {
            List<ProductDetails> found = details.getProductDetailsList();
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK || found.isEmpty()) {
                call.reject("This product is not on sale.", "unavailable");
                return;
            }
            List<BillingFlowParams.ProductDetailsParams> params = new ArrayList<>();
            params.add(BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(found.get(0)).build());
            BillingFlowParams flow = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(params)
                .setObfuscatedAccountId(accountTag)
                .build();
            getActivity().runOnUiThread(() -> {
                buying = call;
                call.setKeepAlive(true);
                BillingResult started = client.launchBillingFlow(getActivity(), flow);
                if (started.getResponseCode() != BillingClient.BillingResponseCode.OK) finishBuying(null, started);
            });
        }));
    }

    @Override
    public void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        Purchase bought = null;
        if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null && !purchases.isEmpty()) {
            bought = purchases.get(0);
        }
        finishBuying(bought, result);
    }

    private void finishBuying(Purchase bought, BillingResult result) {
        PluginCall call = buying;
        buying = null;
        if (call == null) return;
        call.setKeepAlive(false);
        int code = result.getResponseCode();
        if (bought != null) call.resolve(toJs(bought));
        else if (code == BillingClient.BillingResponseCode.USER_CANCELED) call.reject("Cancelled.", "cancelled");
        else if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) call.reject("Already bought.", "owned");
        else call.reject(result.getDebugMessage(), "failed");
    }

    /** The purchases Google Play holds for this player (bought or pending), to give the ones not given yet. */
    @PluginMethod
    public void owned(PluginCall call) {
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build();
        connected(call, () -> client.queryPurchasesAsync(params, (result, purchases) -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                call.reject(result.getDebugMessage(), "unavailable");
                return;
            }
            JSArray list = new JSArray();
            for (Purchase purchase : purchases) list.put(toJs(purchase));
            JSObject answer = new JSObject();
            answer.put("purchases", list);
            call.resolve(answer);
        }));
    }

    private static JSObject toJs(Purchase purchase) {
        JSObject item = new JSObject();
        item.put("productId", purchase.getProducts().isEmpty() ? "" : purchase.getProducts().get(0));
        item.put("purchaseToken", purchase.getPurchaseToken());
        item.put("pending", purchase.getPurchaseState() == Purchase.PurchaseState.PENDING);
        item.put("acknowledged", purchase.isAcknowledged());
        return item;
    }
}
