<template>
    <component :is="'router-view'" v-if="ready"/>
</template>

<script>
export default {
    data () {
        return {
            "ready": false,
        };
    },

    async mounted () {
        this.mask();

        await this.$app.initSession();

        // start router
        this.$.appContext.app.use( this.$app.router );

        await this.$router.isReady();

        this.ready = true;

        this.unmask();
    },

    "methods": {
        mask () {},

        unmask () {},
    },
};
</script>
